'use strict';

// Keep a direct link to each waiter so cancellation never scans the queue.
class WaitQueue {
  #head = null;
  #tail = null;
  size = 0;

  wait(timeout, message, signal) {
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        signal,
        abort: null,
        timer: null,
        prev: this.#tail,
        next: null,
      };
      if (signal) {
        waiter.abort = () => {
          this.#remove(waiter);
          reject(signal.reason);
        };
        signal.addEventListener('abort', waiter.abort, { once: true });
      }
      if (timeout > 0) {
        waiter.timer = setTimeout(() => {
          this.#remove(waiter);
          reject(new Error(message));
        }, timeout);
      }
      if (this.#tail === null) this.#head = waiter;
      else this.#tail.next = waiter;
      this.#tail = waiter;
      this.size++;
    });
  }

  #remove(waiter) {
    const { prev, next, timer, signal, abort } = waiter;
    if (prev === null) this.#head = next;
    else prev.next = next;
    if (next === null) this.#tail = prev;
    else next.prev = prev;
    this.size--;
    if (timer !== null) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', abort);
  }

  shift() {
    const waiter = this.#head;
    if (waiter === null) return null;
    this.#remove(waiter);
    return waiter.resolve;
  }
}

module.exports = { WaitQueue };
