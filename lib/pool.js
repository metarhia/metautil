'use strict';

const { WaitQueue } = require('./wait-queue.js');
const { validateDuration } = require('./timers.js');

class Lease {
  #resource = null;
  #release = null;

  constructor(resource, release) {
    this.#resource = resource;
    this.#release = release;
  }

  get resource() {
    return this.#resource;
  }

  release() {
    if (this.#release === null) {
      throw new Error('Pool: release already released');
    }
    const release = this.#release;
    this.#release = null;
    release();
  }
}

class Pool {
  #items = [];
  #resources = new Map();
  #queue = new WaitQueue();
  #leases = new WeakSet();
  #timeout;
  #maxPending;
  #current = 0;
  #available = 0;

  constructor({ timeout = 0, maxPending = Number.MAX_SAFE_INTEGER } = {}) {
    validateDuration(timeout, 'Pool timeout');
    if (!Number.isSafeInteger(maxPending) || maxPending < 0) {
      throw new TypeError('Pool maxPending must be a nonnegative safe integer');
    }
    this.#timeout = timeout;
    this.#maxPending = maxPending;
  }

  get pending() {
    return this.#queue.size;
  }

  cancelPending(reason) {
    this.#queue.cancelPending(reason);
  }

  next() {
    if (this.#available === 0) return null;
    return this.#nextFree().resource;
  }

  capture(signal) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (this.#items.length === 0) return null;
    if (this.#available === 0) {
      if (this.pending >= this.#maxPending) {
        return Promise.reject(new Error('Pool queue is full'));
      }
      return this.#queue.wait(this.#timeout, 'Pool next item timeout', signal);
    }
    const item = this.#nextFree();
    item.free = false;
    this.#available--;
    return this.#createLease(item);
  }

  async run(fn, signal) {
    const captured = this.capture(signal);
    const lease = await captured;
    if (lease === null) throw new Error('Pool is empty');
    try {
      // The signal may abort after a waiting capture got its lease.
      if (lease !== captured && signal?.aborted) throw signal.reason;
      return await fn(lease.resource);
    } finally {
      lease.release();
    }
  }

  release(lease) {
    if (!this.#leases.has(lease)) {
      throw new Error('Pool: release unexpected lease');
    }
    lease.release();
  }

  isFree(resource) {
    return this.#resources.get(resource)?.free === true;
  }

  add(resource) {
    if (this.#resources.has(resource)) throw new Error('Pool: add duplicates');
    const item = {
      resource,
      free: false,
      release: () => this.#releaseResource(item),
    };
    this.#items.push(item);
    this.#resources.set(resource, item);
    this.#releaseResource(item);
  }

  remove(resource) {
    const item = this.#resources.get(resource);
    if (!item) return false;
    this.#resources.delete(resource);
    if (item.free) this.#available--;
    // Only membership changes move entries in the round-robin array.
    const index = this.#items.indexOf(item);
    this.#items.splice(index, 1);
    if (index < this.#current) this.#current--;
    if (this.#current === this.#items.length) this.#current = 0;
    return true;
  }

  #nextFree() {
    // Called only while at least one item is free.
    const size = this.#items.length;
    let item;
    do {
      item = this.#items[this.#current++];
      if (this.#current === size) this.#current = 0;
    } while (!item.free);
    return item;
  }

  #createLease(item) {
    const lease = new Lease(item.resource, item.release);
    this.#leases.add(lease);
    return lease;
  }

  #releaseResource(item) {
    // A resource re-added under the same key has a different registration.
    if (this.#resources.get(item.resource) !== item) return;
    const resolve = this.#queue.shift();
    if (resolve !== null) return void resolve(this.#createLease(item));
    item.free = true;
    this.#available++;
  }
}

module.exports = { Pool, Lease };
