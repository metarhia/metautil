'use strict';

const { Error } = require('./error.js');
const { validateDuration } = require('./timers.js');

const POLL_INTERVAL = 10;

const toBool = [() => true, () => false];

const timeoutError = (msec) =>
  new Error(`Timeout of ${String(msec)}ms reached`, 'ETIMEOUT');

const abortable = (msec, signal, onElapsed) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return void reject(signal.reason);
    validateDuration(msec);
    if (signal === null) {
      setTimeout(() => {
        onElapsed(resolve, reject);
      }, msec);
      return;
    }
    let timer = null;
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason);
    };
    // Goes first: an invalid signal throws here and must not leave a timer.
    signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      onElapsed(resolve, reject);
    }, msec);
  });

const timeout = (msec, signal = null) =>
  abortable(msec, signal, (resolve, reject) => {
    reject(timeoutError(msec));
  });

const delay = (msec, signal = null) =>
  abortable(msec, signal, (resolve) => {
    resolve();
  });

const timeoutify = (promise, msec) =>
  new Promise((resolve, reject) => {
    let timer = null;
    const settleWith = (settle) => (value) => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      settle(value);
    };
    // Observe late rejections even when the requested duration is invalid.
    Promise.resolve(promise).then(settleWith(resolve), settleWith(reject));
    validateDuration(msec);
    timer = setTimeout(() => {
      timer = null;
      reject(timeoutError(msec));
    }, msec);
  });

// The deadline and the signal are checked between probes, never during one.
const until = async (probe, msec, options = {}) => {
  const { interval = POLL_INTERVAL, signal = null } = options;
  if (signal?.aborted) throw signal.reason;
  validateDuration(msec);
  validateDuration(interval, 'interval');
  const deadline = performance.now() + msec;
  for (;;) {
    let value;
    try {
      value = await probe();
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw error;
    }
    if (signal?.aborted) throw signal.reason;
    if (value) return value;
    const left = deadline - performance.now();
    if (left <= 0) throw timeoutError(msec);
    await delay(Math.min(interval, Math.ceil(left)), signal);
  }
};

const untilAborted = (task, signal = null) => {
  if (!signal) return Promise.resolve(task);
  return new Promise((resolve, reject) => {
    let listening = false;
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason);
    };
    const settleWith = (settle) => (value) => {
      // An invalid signal has already rejected and may lack this method.
      if (listening) signal.removeEventListener('abort', onAbort);
      settle(value);
    };
    // Observe late rejections even when the signal wins.
    Promise.resolve(task).then(settleWith(resolve), settleWith(reject));
    if (signal.aborted) return void reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    listening = true;
  });
};

// Without AbortSignal.any the listeners stay until one of the signals aborts.
const linkSignals = (signals) => {
  const controller = new AbortController();
  for (let i = 0; i < signals.length; i++) {
    const signal = signals[i];
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
  }
  const onAbort = (event) => {
    for (let i = 0; i < signals.length; i++) {
      signals[i].removeEventListener('abort', onAbort);
    }
    controller.abort(event.target.reason);
  };
  for (let i = 0; i < signals.length; i++) {
    signals[i].addEventListener('abort', onAbort, { once: true });
  }
  return controller.signal;
};

// Runtimes may hold the sources of AbortSignal.any weakly, so a source nobody
// else refers to, like an inline AbortSignal.timeout, would be collected.
const signalSources = new WeakMap();

const anySignal = (...signals) => {
  const sources = [];
  for (let i = 0; i < signals.length; i++) {
    const signal = signals[i];
    if (signal === null || signal === undefined) continue;
    if (!(signal instanceof AbortSignal)) {
      throw new TypeError('Signal must be an AbortSignal');
    }
    if (!sources.includes(signal)) sources.push(signal);
  }
  // A single signal is returned as is; no signal at all gives undefined.
  if (sources.length < 2) return sources[0];
  if (typeof AbortSignal.any !== 'function') return linkSignals(sources);
  const combined = AbortSignal.any(sources);
  signalSources.set(combined, sources);
  return combined;
};

const createDeferred = (fn) => ({ fn, timer: null, args: null });

const invokeDeferred = (deferred) => {
  const { fn, args } = deferred;
  deferred.args = null;
  fn(...args);
};

const deferredControls = (deferred, wrapped) => ({
  fn: wrapped,
  cancel: () => {
    if (deferred.timer === null) return;
    clearTimeout(deferred.timer);
    deferred.timer = null;
    deferred.args = null;
  },
  flush: () => {
    if (deferred.timer === null) return;
    clearTimeout(deferred.timer);
    deferred.timer = null;
    if (deferred.args !== null) invokeDeferred(deferred);
  },
});

const throttle = (fn, msec) => {
  const deferred = createDeferred(fn);

  const tick = () => {
    deferred.timer = null;
    if (deferred.args === null) return;
    deferred.timer = setTimeout(tick, msec);
    invokeDeferred(deferred);
  };

  const wrapped = (...args) => {
    deferred.args = args;
    if (deferred.timer === null) tick();
  };

  return deferredControls(deferred, wrapped);
};

const debounce = (fn, msec) => {
  const deferred = createDeferred(fn);

  const elapsed = () => {
    deferred.timer = null;
    invokeDeferred(deferred);
  };

  const wrapped = (...args) => {
    deferred.args = args;
    if (deferred.timer !== null) clearTimeout(deferred.timer);
    deferred.timer = setTimeout(elapsed, msec);
  };

  return deferredControls(deferred, wrapped);
};

module.exports = {
  toBool,
  timeout,
  delay,
  timeoutify,
  until,
  untilAborted,
  anySignal,
  throttle,
  debounce,
};
