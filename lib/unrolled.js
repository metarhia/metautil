'use strict';

class UnrolledNode {
  constructor(size) {
    this.length = 0;
    this.size = size;
    this.buffer = new Array(size);
    this.readIndex = 0;
    this.writeIndex = 0;
    this.next = null;
  }

  reset() {
    this.readIndex = 0;
    this.writeIndex = 0;
    this.length = 0;
    this.next = null;
  }

  clear() {
    const buffer = this.buffer;
    const end = this.writeIndex;
    for (let i = this.readIndex; i < end; i++) {
      buffer[i] = undefined;
    }
    this.reset();
  }

  enqueue(item) {
    if (this.writeIndex >= this.size) return false;
    this.buffer[this.writeIndex++] = item;
    this.length++;
    return true;
  }

  dequeue() {
    let item = undefined;
    if (this.length === 0) return item;
    const index = this.readIndex++;
    item = this.buffer[index];
    this.buffer[index] = undefined;
    this.length--;
    return item;
  }
}

class NodePool {
  instances = [];

  constructor(count, factory) {
    this.count = count;
    this.factory = factory;
  }

  acquire() {
    return this.instances.pop() ?? this.factory();
  }

  release(instance) {
    const { instances, count } = this;
    if (instances.length < count) instances.push(instance);
  }
}

class UnrolledList {
  #size = 0;
  #head = null;
  #tail = null;
  #pool = null;

  constructor(options = {}) {
    const { nodeSize = 1024, poolSize = 2 } = options;
    if (!Number.isInteger(nodeSize) || nodeSize <= 0 || nodeSize > 0xffffffff) {
      throw new RangeError(
        'UnrolledList nodeSize must be a positive array length',
      );
    }
    if (!Number.isSafeInteger(poolSize) || poolSize < 0) {
      throw new RangeError(
        'UnrolledList poolSize must be a nonnegative integer',
      );
    }
    const pool = new NodePool(poolSize, () => new UnrolledNode(nodeSize));
    this.#pool = pool;
    const node = pool.acquire();
    this.#head = node;
    this.#tail = node;
  }

  get size() {
    return this.#size;
  }

  static fromArray(values, options) {
    const list = new UnrolledList(options);
    const { length } = values;
    for (let i = 0; i < length; i++) list.enqueue(values[i]);
    return list;
  }

  enqueue(item) {
    const head = this.#head;
    if (!head.enqueue(item)) {
      const node = this.#pool.acquire();
      head.next = node;
      this.#head = node;
      node.enqueue(item);
    }
    this.#size++;
  }

  dequeue() {
    let item;
    if (this.#size > 0) {
      const tail = this.#tail;
      item = tail.dequeue();
      this.#size--;
      if (tail.length === 0) {
        const next = tail.next;
        if (next !== null) {
          this.#tail = next;
          this.#pool.release(tail);
        }
        tail.reset();
      }
    }
    return item;
  }

  peek() {
    let item = undefined;
    if (this.#size > 0) {
      const tail = this.#tail;
      item = tail.buffer[tail.readIndex];
    }
    return item;
  }

  isEmpty() {
    return this.#size === 0;
  }

  includes(value) {
    const findNaN = Number.isNaN(value);
    for (let node = this.#tail; node !== null; node = node.next) {
      const { buffer, readIndex, writeIndex } = node;
      for (let i = readIndex; i < writeIndex; i++) {
        const item = buffer[i];
        if (item === value || (findNaN && Number.isNaN(item))) return true;
      }
    }
    return false;
  }

  toArray() {
    const result = new Array(this.#size);
    let index = 0;
    for (let node = this.#tail; node !== null; node = node.next) {
      const { buffer, readIndex, writeIndex } = node;
      for (let i = readIndex; i < writeIndex; i++) result[index++] = buffer[i];
    }
    return result;
  }

  [Symbol.iterator]() {
    let node = this.#tail;
    let index = node.readIndex;
    return {
      next() {
        if (node === null) return { done: true, value: undefined };
        if (index >= node.writeIndex) {
          node = node.next;
          if (node === null) return { done: true, value: undefined };
          index = node.readIndex;
        }
        return { done: false, value: node.buffer[index++] };
      },
      [Symbol.iterator]() {
        return this;
      },
    };
  }

  clear() {
    const pool = this.#pool;
    let node = this.#tail.next;
    this.#tail.clear();
    while (node !== null) {
      const next = node.next;
      node.clear();
      pool.release(node);
      node = next;
    }
    this.#head = this.#tail;
    this.#size = 0;
  }
}

module.exports = { UnrolledList, UnrolledNode, NodePool };
