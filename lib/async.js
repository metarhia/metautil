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
  throttle,
  debounce,
};
