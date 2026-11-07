'use strict';

const DONE = { done: true, value: undefined };
const DEFAULT_MAX_LISTENERS = 10;

const isEmpty = (head, items) => head >= items.length;

class EventIterator {
  #values = [];
  #valueHead = 0;
  #readers = [];
  #readerHead = 0;
  #emitter = null;
  #eventName = '';
  #listener = null;
  #onerror = null;
  #done = false;
  #detached = false;

  constructor(emitter, eventName) {
    this.#emitter = emitter;
    this.#eventName = eventName;

    this.#listener = (value) => {
      if (this.#detached) return;
      if (!isEmpty(this.#readerHead, this.#readers)) {
        const reader = this.#readers[this.#readerHead];
        this.#readers[this.#readerHead] = undefined;
        this.#readerHead++;
        if (isEmpty(this.#readerHead, this.#readers)) {
          this.#readers = [];
          this.#readerHead = 0;
        }
        reader.resolve({ done: false, value });
        return;
      }
      this.#values.push(value);
    };
    emitter.on(eventName, this.#listener);

    this.#onerror = (error) => {
      this.#detach();
      this.#rejectReaders(error);
    };
    emitter.on('error', this.#onerror);
  }

  next() {
    if (this.#done) return Promise.resolve(DONE);
    if (!isEmpty(this.#valueHead, this.#values)) {
      const value = this.#values[this.#valueHead];
      this.#values[this.#valueHead] = undefined;
      this.#valueHead++;
      if (isEmpty(this.#valueHead, this.#values)) {
        this.#values = [];
        this.#valueHead = 0;
      }
      return Promise.resolve({ done: false, value });
    }
    return new Promise((resolve, reject) => {
      this.#readers.push({ resolve, reject });
    });
  }

  #rejectReaders(error) {
    const readers = this.#readers;
    const head = this.#readerHead;
    this.#readers = [];
    this.#readerHead = 0;
    for (let i = head; i < readers.length; i++) readers[i].reject(error);
  }

  #resolveReaders() {
    const readers = this.#readers;
    const head = this.#readerHead;
    this.#readers = [];
    this.#readerHead = 0;
    for (let i = head; i < readers.length; i++) readers[i].resolve(DONE);
  }

  #detach() {
    if (this.#detached) return;
    this.#detached = true;
    this.#done = true;
    this.#emitter.off(this.#eventName, this.#listener);
    this.#emitter.off('error', this.#onerror);
    this.#values = [];
    this.#valueHead = 0;
  }

  async return() {
    this.#detach();
    this.#resolveReaders();
    return DONE;
  }

  async throw() {
    this.#detach();
    this.#resolveReaders();
    return DONE;
  }
}

class EventIterable {
  #emitter = null;
  #eventName = '';

  constructor(emitter, eventName) {
    this.#emitter = emitter;
    this.#eventName = eventName;
  }

  [Symbol.asyncIterator]() {
    return new EventIterator(this.#emitter, this.#eventName);
  }
}

class Emitter {
  #events = new Map();
  #maxListeners = DEFAULT_MAX_LISTENERS;

  constructor(options = {}) {
    this.#maxListeners = options.maxListeners ?? DEFAULT_MAX_LISTENERS;
  }

  emit(eventName, value) {
    const event = this.#events.get(eventName);
    if (event === undefined) {
      if (eventName !== 'error') return Promise.resolve();
      throw new Error('Unhandled error');
    }
    const listeners = event.on.slice();
    this.#dropOnce(eventName, event);
    const promises = new Array(listeners.length);
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i];
      promises[i] = (async () => listener(value))();
    }
    return Promise.all(promises).then(() => undefined);
  }

  #dropOnce(eventName, event) {
    if (event.once.size === 0) return;
    const remaining = [];
    const listeners = event.on;
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i];
      if (!event.once.has(listener)) remaining.push(listener);
    }
    if (remaining.length === 0) {
      this.#events.delete(eventName);
      return;
    }
    this.#events.set(eventName, { on: remaining, once: new Set() });
  }

  #addListener(eventName, listener, isOnce) {
    const event = this.#events.get(eventName);
    const count = event === undefined ? 0 : event.on.length;
    if (event !== undefined && event.on.includes(listener)) {
      throw new Error('Duplicate listeners detected');
    }
    if (count >= this.#maxListeners) {
      const max = String(this.#maxListeners);
      throw new Error(
        `MaxListenersExceededWarning: Possible memory leak. ` +
          `Current maxListeners is ${max}.`,
      );
    }
    const record = event ?? { on: [], once: new Set() };
    if (event === undefined) this.#events.set(eventName, record);
    record.on.push(listener);
    if (isOnce) record.once.add(listener);
  }

  on(eventName, listener) {
    this.#addListener(eventName, listener, false);
  }

  once(eventName, listener) {
    this.#addListener(eventName, listener, true);
  }

  off(eventName, listener) {
    if (listener === undefined || listener === null) {
      return void this.#events.delete(eventName);
    }
    const event = this.#events.get(eventName);
    if (event === undefined) return;
    const index = event.on.indexOf(listener);
    if (index > -1) event.on.splice(index, 1);
    event.once.delete(listener);
  }

  toPromise(eventName) {
    return new Promise((resolve) => {
      this.once(eventName, resolve);
    });
  }

  toAsyncIterable(eventName) {
    return new EventIterable(this, eventName);
  }

  clear(eventName) {
    if (eventName === undefined) return void this.#events.clear();
    this.#events.delete(eventName);
  }

  listeners(eventName) {
    if (eventName === undefined) throw new Error('Expected eventName');
    const event = this.#events.get(eventName);
    if (event === undefined) return [];
    return event.on.slice();
  }

  listenerCount(eventName) {
    return this.listeners(eventName).length;
  }

  eventNames() {
    const names = this.#events.keys();
    return Array.from(names);
  }
}

module.exports = { Emitter };
