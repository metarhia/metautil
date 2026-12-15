'use strict';

const { Error } = require('./error.js');

const toBool = [() => true, () => false];

const timeoutError = (msec) =>
  new Error(`Timeout of ${String(msec)}ms reached`, 'ETIMEOUT');

const abortable = (msec, signal, onElapsed) =>
  new Promise((resolve, reject) => {
    if (signal === null) {
      setTimeout(() => {
        onElapsed(resolve, reject);
      }, msec);
      return;
    }
    if (signal.aborted) return void reject(signal.reason);
    let timer = null;
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason);
    };
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      onElapsed(resolve, reject);
    }, msec);
    signal.addEventListener('abort', onAbort, { once: true });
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
    const timer = setTimeout(() => {
      reject(timeoutError(msec));
    }, msec);
    const settleWith = (settle) => (value) => {
      clearTimeout(timer);
      settle(value);
    };
    Promise.resolve(promise).then(settleWith(resolve), settleWith(reject));
  });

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
  throttle,
  debounce,
};
