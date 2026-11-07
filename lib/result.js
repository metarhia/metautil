'use strict';

const NO_DEFAULT = Symbol('NoDefault');

class Result {
  #value = null;
  #error = null;
  #failed = false;

  constructor(value, error) {
    const hasValue = arguments.length > 0;
    const hasError = arguments.length > 1;
    this.#value = hasValue ? value : null;
    this.#failed = hasError && error !== null;
    this.#error = this.#failed ? error : null;
  }

  static ok(value = null) {
    return new Result(value, null);
  }

  static fail(error) {
    const result = new Result();
    result.#failed = true;
    result.#value = null;
    result.#error = arguments.length === 0 ? null : error;
    return result;
  }

  static from(fn) {
    try {
      const value = fn();
      return Result.ok(value);
    } catch (error) {
      return Result.fail(error);
    }
  }

  static async fromAsync(fn) {
    try {
      const value = await fn();
      return Result.ok(value);
    } catch (error) {
      return Result.fail(error);
    }
  }

  get value() {
    return this.#value;
  }

  get error() {
    return this.#error;
  }

  get ok() {
    return !this.#failed;
  }

  match({ ok, fail }) {
    if (this.#failed) return fail(this.#error);
    return ok(this.#value);
  }

  [Symbol.toPrimitive]() {
    return !this.#failed;
  }

  unwrap(defaultValue = NO_DEFAULT) {
    if (!this.#failed) return this.#value;
    if (defaultValue === NO_DEFAULT) throw this.#error;
    return defaultValue;
  }

  map(fn) {
    if (this.#failed) return this;
    return Result.from(() => fn(this.#value));
  }
}

module.exports = { Result };
