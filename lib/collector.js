'use strict';

const COLLECTOR_SPECIAL_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const isThenable = (value) => {
  if (value === null) return false;
  const type = typeof value;
  if (type !== 'object' && type !== 'function') return false;
  return typeof value.then === 'function';
};

const writeCollectorKey = (target, key, value) => {
  if (!COLLECTOR_SPECIAL_KEYS.has(key)) {
    target[key] = value;
    return;
  }
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
};

class Collector {
  done = false;
  data = {};
  keys = [];
  count = 0;
  exact = true;
  reassign = false;
  timeout = 0;
  defaults = {};
  validate = null;
  #promise = null;
  #resolve = null;
  #reject = null;
  #cause = null;
  #controller = null;
  #signal = null;
  #timer = null;

  constructor(keys, options = {}) {
    const seen = new Set();
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (seen.has(key)) {
        throw new TypeError(`Duplicate collector key: ${key}`);
      }
      seen.add(key);
    }
    const { exact = true, reassign = false } = options;
    const { timeout = 0, defaults = {}, validate = null } = options;
    this.validate = validate;
    this.keys = keys;
    this.exact = Boolean(exact);
    this.reassign = Boolean(reassign);
    if (typeof defaults === 'object' && defaults !== null) {
      this.defaults = defaults;
    }
    this.#controller = new AbortController();
    this.#signal = this.#controller.signal;
    if (keys.length === 0) this.done = true;
    if (typeof timeout === 'number') this.timeout = timeout;
    if (this.timeout > 0 && !this.done) this.#armTimer();
  }

  #armTimer() {
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (this.done) return;
      this.#applyDefaults();
      if (this.done) return;
      const reason = new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError',
      );
      this.#controller.abort(reason);
      this.fail(reason);
    }, this.timeout);
  }

  #clearTimer() {
    if (this.#timer === null) return;
    clearTimeout(this.#timer);
    this.#timer = null;
  }

  #applyDefaults() {
    const defaults = this.defaults;
    const names = Object.keys(defaults);
    for (let i = 0; i < names.length; i++) {
      const key = names[i];
      if (!Object.hasOwn(this.data, key)) this.set(key, defaults[key]);
    }
  }

  get signal() {
    return this.#signal;
  }

  set(key, value) {
    if (this.done) return;
    const expected = this.keys.includes(key);
    if (!expected && this.exact) {
      this.fail(new Error(`Unexpected key: ${key}`));
      return;
    }
    const has = Object.hasOwn(this.data, key);
    if (has && !this.reassign) {
      const error = new Error('Collector reassign mode is off');
      this.fail(error);
      return;
    }
    if (!has && expected) this.count++;
    writeCollectorKey(this.data, key, value);
    if (this.count !== this.keys.length) return;
    this.done = true;
    if (this.validate !== null) {
      try {
        this.validate(this.data);
      } catch (error) {
        this.#cause = error;
      }
    }
    this.#finish();
  }

  take(key, fn, ...args) {
    try {
      fn(...args, (error, data) => {
        if (error !== null && error !== undefined) this.fail(error);
        else this.set(key, data);
      });
    } catch (error) {
      this.fail(error);
    }
  }

  wait(key, fn, ...args) {
    try {
      const promise = isThenable(fn) ? fn : fn(...args);
      this.#subscribe(key, promise);
    } catch (error) {
      this.fail(error);
    }
  }

  collect(sources) {
    const names = Object.keys(sources);
    for (let i = 0; i < names.length; i++) {
      const key = names[i];
      this.#subscribe(key, sources[key]);
    }
  }

  #subscribe(key, thenable) {
    try {
      thenable.then(
        (data) => {
          this.set(key, data);
        },
        (error) => {
          this.fail(error);
        },
      );
    } catch (error) {
      this.fail(error);
    }
  }

  fail(error) {
    if (this.done) return;
    this.done = true;
    this.#cause = error ?? new Error('Collector aborted');
    this.#clearTimer();
    if (!this.#controller.signal.aborted) this.#controller.abort();
    this.#settle();
  }

  abort() {
    this.fail();
  }

  #finish() {
    this.#clearTimer();
    this.#settle();
  }

  #settle() {
    this.#clearTimer();
    if (this.#resolve === null) return;
    const resolve = this.#resolve;
    const reject = this.#reject;
    this.#resolve = null;
    this.#reject = null;
    if (this.#cause !== null) reject(this.#cause);
    else resolve(this.data);
  }

  #ensure() {
    if (this.#promise !== null) return this.#promise;
    this.#promise = new Promise((resolve, reject) => {
      this.#resolve = resolve;
      this.#reject = reject;
    });
    if (this.done) this.#settle();
    return this.#promise;
  }

  then(onFulfilled, onRejected = null) {
    return this.#ensure().then(onFulfilled, onRejected);
  }
}

const collect = (keys, options) => new Collector(keys, options);

module.exports = { Collector, collect };
