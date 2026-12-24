'use strict';

const { WaitQueue } = require('./wait-queue.js');
const { validateDuration } = require('./timers.js');

class Semaphore {
  #queue = new WaitQueue();
  #counter;
  #concurrency;
  #size;
  #timeout;

  constructor({ concurrency, size = 0, timeout = 0 }) {
    if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
      throw new TypeError(
        'Semaphore concurrency must be a positive safe integer',
      );
    }
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new TypeError('Semaphore size must be a nonnegative safe integer');
    }
    validateDuration(timeout, 'Semaphore timeout');
    this.#concurrency = concurrency;
    this.#counter = concurrency;
    this.#timeout = timeout;
    this.#size = size;
  }

  get concurrency() {
    return this.#concurrency;
  }

  get size() {
    return this.#size;
  }

  get timeout() {
    return this.#timeout;
  }

  get counter() {
    return this.#counter;
  }

  get pending() {
    return this.#queue.size;
  }

  get empty() {
    return this.#counter === this.#concurrency;
  }

  take(signal) {
    if (signal?.aborted) throw signal.reason;
    if (this.#counter > 0) {
      this.#counter--;
      return null;
    }
    if (this.pending >= this.#size) {
      throw new Error('Semaphore queue is full');
    }
    return this.#queue.wait(this.#timeout, 'Semaphore timeout', signal);
  }

  enter(signal) {
    try {
      return this.take(signal) ?? Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  cancelPending(reason) {
    this.#queue.cancelPending(reason);
  }

  leave() {
    const resolve = this.#queue.shift();
    if (resolve !== null) return void resolve();
    if (this.#counter === this.#concurrency) {
      throw new Error('Semaphore over-release');
    }
    this.#counter++;
  }

  async run(fn, signal) {
    const wait = this.take(signal);
    if (wait) await wait;
    try {
      // The signal may abort after the slot was handed over.
      if (signal?.aborted) throw signal.reason;
      return await fn();
    } finally {
      this.leave();
    }
  }
}

module.exports = { Semaphore };
