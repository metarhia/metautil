'use strict';

const { WaitQueue } = require('./wait-queue.js');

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
  #current = 0;
  #available = 0;

  constructor({ timeout = 0 } = {}) {
    if (!Number.isFinite(timeout) || timeout < 0) {
      throw new TypeError('Pool timeout must be a finite number >= 0');
    }
    this.#timeout = timeout;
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
      return this.#queue.wait(this.#timeout, 'Pool next item timeout', signal);
    }
    const item = this.#nextFree();
    item.free = false;
    this.#available--;
    return this.#createLease(item);
  }

  async run(fn, signal) {
    const lease = await this.capture(signal);
    if (lease === null) throw new Error('Pool is empty');
    try {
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
    const resolve = this.#queue.shift();
    if (resolve !== null) return void resolve(this.#createLease(item));
    item.free = true;
    this.#available++;
  }
}

module.exports = { Pool, Lease };
