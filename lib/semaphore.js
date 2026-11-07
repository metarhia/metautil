'use strict';

const isPositiveInt = (value) => Number.isSafeInteger(value) && value > 0;

const isNonNegativeInt = (value) => Number.isSafeInteger(value) && value >= 0;

const isNonNegativeTime = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

class Semaphore {
  constructor({ concurrency, size = 0, timeout = 0 }) {
    if (!isPositiveInt(concurrency)) {
      throw new TypeError(
        'Semaphore concurrency must be a positive safe integer',
      );
    }
    if (!isNonNegativeInt(size)) {
      throw new TypeError('Semaphore size must be a nonnegative safe integer');
    }
    if (!isNonNegativeTime(timeout)) {
      throw new TypeError('Semaphore timeout must be a finite number >= 0');
    }
    this.concurrency = concurrency;
    this.counter = concurrency;
    this.timeout = timeout;
    this.size = size;
    this.queue = [];
  }

  get empty() {
    return this.queue.length === 0 && this.counter === this.concurrency;
  }

  enter() {
    return new Promise((resolve, reject) => {
      if (this.counter > 0) {
        this.counter--;
        resolve();
        return;
      }
      if (this.queue.length >= this.size) {
        reject(new Error('Semaphore queue is full'));
        return;
      }
      const waiting = { resolve, reject, timer: null, settled: false };
      if (this.timeout > 0) {
        waiting.timer = setTimeout(() => {
          if (waiting.settled) return;
          const position = this.queue.indexOf(waiting);
          if (position === -1) return;
          this.queue.splice(position, 1);
          waiting.settled = true;
          waiting.timer = null;
          waiting.reject(new Error('Semaphore timeout'));
        }, this.timeout);
      }
      this.queue.push(waiting);
    });
  }

  leave() {
    if (this.queue.length > 0) {
      const waiting = this.queue.shift();
      if (waiting.timer !== null) {
        clearTimeout(waiting.timer);
        waiting.timer = null;
      }
      if (waiting.settled) return;
      waiting.settled = true;
      waiting.resolve();
      return;
    }
    if (this.counter >= this.concurrency) {
      throw new Error('Semaphore over-release');
    }
    this.counter++;
  }
}

module.exports = { Semaphore };
