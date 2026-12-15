'use strict';

const { WaitQueue } = require('./wait-queue.js');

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
    if (!Number.isFinite(timeout) || timeout < 0) {
      throw new TypeError('Semaphore timeout must be a finite number >= 0');
    }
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

  enter(signal) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (this.#counter > 0) {
      this.#counter--;
      return Promise.resolve();
    }
    if (this.pending >= this.#size) {
      return Promise.reject(new Error('Semaphore queue is full'));
    }
    return this.#queue.wait(this.#timeout, 'Semaphore timeout', signal);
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
    await this.enter(signal);
    try {
      return await fn();
    } finally {
      this.leave();
    }
  }
}

module.exports = { Semaphore };
