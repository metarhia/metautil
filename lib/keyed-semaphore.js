'use strict';

const { Semaphore } = require('./semaphore.js');

// A key is tracked only while one of its permits is held, so idle keys
// leave nothing behind.
class KeyedSemaphore {
  #semaphores = new Map();
  #options = null;

  constructor(options) {
    if (options === undefined) return;
    const { concurrency, size = 0, timeout = 0 } = options;
    this.#options = { concurrency, size, timeout };
    // Invalid defaults fail here, not at the first take
    this.#create();
  }

  // The options of a key replace the defaults as a whole
  #create(options) {
    const selected = options ?? this.#options;
    if (selected === null) {
      throw new TypeError('Semaphore options are required');
    }
    return new Semaphore(selected);
  }

  get count() {
    return this.#semaphores.size;
  }

  get(key) {
    return this.#semaphores.get(key);
  }

  // Options apply when the key starts being tracked, a tracked key keeps
  // the options it started with
  take(key, signal, options) {
    const semaphores = this.#semaphores;
    let semaphore = semaphores.get(key);
    if (semaphore) return semaphore.take(signal);
    if (signal?.aborted) throw signal.reason;
    semaphore = this.#create(options);
    semaphores.set(key, semaphore);
    return semaphore.take(signal);
  }

  enter(key, signal, options) {
    try {
      return this.take(key, signal, options) ?? Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  cancelPending(reason) {
    for (const semaphore of this.#semaphores.values()) {
      semaphore.cancelPending(reason);
    }
  }

  leave(key) {
    const semaphores = this.#semaphores;
    const semaphore = semaphores.get(key);
    if (!semaphore) throw new Error('Semaphore over-release');
    semaphore.leave();
    if (semaphore.empty) semaphores.delete(key);
  }

  async run(key, fn, signal, options) {
    const wait = this.take(key, signal, options);
    if (wait) await wait;
    try {
      // The signal may abort after the slot was handed over.
      if (signal?.aborted) throw signal.reason;
      return await fn();
    } finally {
      this.leave(key);
    }
  }
}

module.exports = { KeyedSemaphore };
