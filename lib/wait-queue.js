'use strict';

// Keep a direct link to each waiter so cancellation never scans the queue.
class WaitQueue {
  #head = null;
  #tail = null;
  #signals = null;
  size = 0;

  // One listener per signal, even when a whole batch shares cancellation.
  #abort = ({ target }) => {
    const waiters = this.#signals.get(target);
    if (!waiters) return;
    for (const waiter of waiters) this.#reject(waiter, target.reason);
  };

  wait(timeout, message, signal) {
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        signal,
        timer: null,
        prev: this.#tail,
        next: null,
      };
      if (signal) {
        this.#signals ??= new Map();
        let waiters = this.#signals.get(signal);
        if (!waiters) {
          signal.addEventListener('abort', this.#abort);
          waiters = new Set();
          this.#signals.set(signal, waiters);
        }
        waiters.add(waiter);
      }
      if (timeout > 0) {
        waiter.timer = setTimeout(() => {
          this.#reject(waiter, new Error(message));
        }, timeout);
      }
      if (this.#tail === null) this.#head = waiter;
      else this.#tail.next = waiter;
      this.#tail = waiter;
      this.size++;
    });
  }

  #remove(waiter) {
    const { prev, next, timer, signal } = waiter;
    waiter.resolve = null;
    waiter.reject = null;
    waiter.prev = null;
    waiter.next = null;
    if (prev === null) this.#head = next;
    else prev.next = next;
    if (next === null) this.#tail = prev;
    else next.prev = prev;
    this.size--;
    if (timer !== null) clearTimeout(timer);
    if (signal) {
      const waiters = this.#signals.get(signal);
      waiters.delete(waiter);
      if (waiters.size === 0) {
        this.#signals.delete(signal);
        signal.removeEventListener('abort', this.#abort);
      }
    }
  }

  #reject(waiter, reason) {
    const { reject, signal } = waiter;
    if (reject === null) return;
    this.#remove(waiter);
    reject(signal?.aborted ? signal.reason : reason);
  }

  cancelPending(reason = new DOMException('Wait cancelled', 'AbortError')) {
    while (this.#head !== null) this.#reject(this.#head, reason);
  }

  shift() {
    while (this.#head !== null) {
      const waiter = this.#head;
      const { signal, resolve } = waiter;
      // An earlier abort listener may release a slot during dispatch.
      if (signal?.aborted) {
        this.#reject(waiter, signal.reason);
        continue;
      }
      this.#remove(waiter);
      return resolve;
    }
    return null;
  }
}

module.exports = { WaitQueue };
