'use strict';

const { writeObjectKey } = require('./keys.js');

class Collector {
  #expected;
  #count = 0;
  #state = 'pending';
  #cause;
  #promise = null;
  #resolve = null;
  #reject = null;
  #controller = null;
  #timer = null;

  #data = {};
  #timeout;

  exact;
  reassign;
  defaults;
  validate;

  constructor(keys, options = {}) {
    const { exact = true, reassign = false, timeout = 0 } = options;
    const { defaults = {}, validate = null } = options;
    const expected = new Set();
    for (const key of keys) {
      if (typeof key !== 'string') throw new TypeError('Expected string key');
      if (expected.has(key)) {
        throw new TypeError(`Duplicate collector key: ${key}`);
      }
      expected.add(key);
    }
    this.#expected = expected;
    this.exact = Boolean(exact);
    this.reassign = Boolean(reassign);
    this.#timeout = timeout;
    this.defaults = defaults ?? {};
    this.validate = validate;
    if (!Number.isFinite(timeout) || timeout < 0) {
      throw new TypeError('Collector timeout must be a finite number >= 0');
    }
    if (timeout > 0) this.#timer = setTimeout(() => this.#expire(), timeout);
    if (expected.size === 0) this.#complete();
  }

  get data() {
    return this.#data;
  }

  get timeout() {
    return this.#timeout;
  }

  get keys() {
    return Array.from(this.#expected);
  }

  get count() {
    return this.#count;
  }

  get done() {
    return this.#state === 'fulfilled' || this.#state === 'rejected';
  }

  get signal() {
    this.#controller ??= new AbortController();
    return this.#controller.signal;
  }

  #expire() {
    this.#timer = null;
    try {
      const defaults = this.defaults;
      for (const key of Object.keys(defaults)) {
        if (this.#state !== 'pending') break;
        if (!Object.hasOwn(this.#data, key)) this.set(key, defaults[key]);
      }
    } catch (error) {
      this.fail(error);
      return;
    }
    if (this.done) return;
    this.fail(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError',
      ),
    );
  }

  set(key, value) {
    if (this.#state !== 'pending') return;
    const expected = this.#expected.has(key);
    if (typeof key !== 'string' || (!expected && this.exact)) {
      this.fail(new Error(`Unexpected key: ${String(key)}`));
      return;
    }
    const has = Object.hasOwn(this.#data, key);
    if (has && !this.reassign) {
      this.fail(new Error('Collector reassign mode is off'));
      return;
    }
    if (!has && expected) this.#count++;
    writeObjectKey(this.#data, key, value);
    if (this.#count === this.#expected.size) this.#complete();
  }

  #complete() {
    // A callable "then" would cause Promise resolution to call user data.
    if (typeof this.#data.then === 'function') {
      this.fail(new TypeError('Collector data cannot be a thenable'));
      return;
    }
    if (this.validate !== null) {
      this.#state = 'validating';
      try {
        const result = this.validate(this.#data);
        if (typeof result?.then === 'function') {
          Promise.resolve(result).then(
            () => this.#finish('fulfilled'),
            (error) => this.fail(error),
          );
          return;
        }
      } catch (error) {
        this.fail(error);
        return;
      }
    }
    this.#finish('fulfilled');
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

  wait(key, source, ...args) {
    try {
      const value = typeof source === 'function' ? source(...args) : source;
      Promise.resolve(value).then(
        (data) => this.set(key, data),
        (error) => this.fail(error),
      );
    } catch (error) {
      this.fail(error);
    }
  }

  collect(sources) {
    for (const key of Object.keys(sources)) this.wait(key, sources[key]);
  }

  fail(error) {
    this.#finish('rejected', error);
  }

  abort(reason = new DOMException('Collector aborted', 'AbortError')) {
    this.fail(reason);
  }

  #finish(state, cause) {
    if (this.done) return;
    this.#state = state;
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    if (state === 'rejected') {
      this.#cause = cause;
      this.#controller ??= new AbortController();
      this.#controller.abort(this.#cause);
      this.#reject?.(this.#cause);
    } else {
      this.#resolve?.(this.#data);
    }
    this.#resolve = null;
    this.#reject = null;
  }

  then(onFulfilled, onRejected) {
    this.#promise ??= new Promise((resolve, reject) => {
      if (this.#state === 'fulfilled') return void resolve(this.#data);
      if (this.#state === 'rejected') return void reject(this.#cause);
      this.#resolve = resolve;
      this.#reject = reject;
    });
    return this.#promise.then(onFulfilled, onRejected);
  }
}

const collect = (keys, options) => new Collector(keys, options);

module.exports = { Collector, collect };
