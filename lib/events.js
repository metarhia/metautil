'use strict';

const { CircularBuffer } = require('./circular.js');

const DONE = Object.freeze({ done: true, value: undefined });
const DEFAULT_MAX_LISTENERS = 10;

class EventIterator {
  #values = null;
  #readers = null;
  #emitter;
  #eventName;
  #listener;
  #onerror = null;
  #signal = null;
  #onabort = null;
  #failure = null;

  constructor(emitter, eventName, signal) {
    if (signal?.aborted) {
      this.#emitter = null;
      this.#failure = { error: signal.reason };
      return;
    }
    this.#emitter = emitter;
    this.#eventName = eventName;
    this.#listener = (value) => {
      if (this.#emitter === null || this.#signal?.aborted) return;
      const reader = this.#readers?.shift();
      if (reader) {
        reader.resolve({ done: false, value });
        return;
      }
      this.#values ??= new CircularBuffer();
      this.#values.push(value);
    };
    emitter.on(eventName, this.#listener);
    if (eventName !== 'error') {
      this.#onerror = (error) => this.#close({ error });
      try {
        emitter.on('error', this.#onerror);
      } catch (error) {
        emitter.off(eventName, this.#listener);
        throw error;
      }
    }
    if (signal) {
      this.#signal = signal;
      this.#onabort = () => {
        this.#values = null;
        this.#close({ error: signal.reason });
      };
      signal.addEventListener('abort', this.#onabort, { once: true });
    }
  }

  next() {
    if (this.#values?.size) {
      const value = this.#values.shift();
      return Promise.resolve({ done: false, value });
    }
    if (this.#failure !== null) {
      this.#values = null;
      const { error } = this.#failure;
      this.#failure = null;
      return Promise.reject(error);
    }
    if (this.#emitter === null) return Promise.resolve(DONE);
    return new Promise((resolve, reject) => {
      this.#readers ??= new CircularBuffer();
      this.#readers.push({ resolve, reject });
    });
  }

  #close(failure = null) {
    if (this.#emitter === null) return;
    this.#emitter.off(this.#eventName, this.#listener);
    if (this.#onerror !== null) this.#emitter.off('error', this.#onerror);
    this.#emitter = null;
    if (this.#signal !== null) {
      this.#signal.removeEventListener('abort', this.#onabort);
      this.#signal = null;
      this.#onabort = null;
    }
    const readers = this.#readers;
    this.#readers = null;
    if (!readers?.size) {
      // A slow consumer must see the error after the last buffered event.
      this.#failure = failure;
      return;
    }
    while (readers.size > 0) {
      const reader = readers.shift();
      if (failure === null) reader.resolve(DONE);
      else reader.reject(failure.error);
    }
  }

  async return() {
    this.#close();
    this.#values = null;
    this.#failure = null;
    return DONE;
  }

  async throw(error) {
    this.#close({ error });
    this.#values = null;
    this.#failure = null;
    throw error;
  }

  [Symbol.asyncIterator]() {
    return this;
  }
}

class EventIterable {
  #emitter = null;
  #eventName = '';
  #signal;

  constructor(emitter, eventName, signal) {
    this.#emitter = emitter;
    this.#eventName = eventName;
    this.#signal = signal;
  }

  [Symbol.asyncIterator]() {
    return new EventIterator(this.#emitter, this.#eventName, this.#signal);
  }
}

class Emitter {
  #events = new Map();
  #maxListeners = DEFAULT_MAX_LISTENERS;

  constructor(options = {}) {
    this.#maxListeners = options.maxListeners ?? DEFAULT_MAX_LISTENERS;
  }

  async emit(eventName, value) {
    const event = this.#events.get(eventName);
    if (event === undefined) {
      if (eventName === 'error') throw value ?? new Error('Unhandled error');
      return;
    }
    // Updates replace the array to keep this snapshot stable during emit.
    const listeners = event.on;
    this.#dropOnce(eventName, event);
    let pending = null;
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i];
      try {
        const result = listener(value);
        if (result === null) continue;
        const type = typeof result;
        if (type !== 'object' && type !== 'function') continue;
        pending ??= [];
        pending.push(result);
      } catch (error) {
        pending ??= [];
        pending.push(Promise.reject(error));
      }
    }
    if (pending !== null) await Promise.all(pending);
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
    if (event === undefined) {
      const once = new Set();
      if (isOnce) once.add(listener);
      this.#events.set(eventName, { on: [listener], once });
    } else {
      event.on = [...event.on, listener];
      if (isOnce) event.once.add(listener);
    }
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
    if (index === -1) return;
    if (event.on.length === 1) return void this.#events.delete(eventName);
    event.on = event.on.slice();
    event.on.splice(index, 1);
    event.once.delete(listener);
  }

  toPromise(eventName, signal) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
      if (!signal) return void this.once(eventName, resolve);
      let onEvent = null;
      const onAbort = () => {
        this.off(eventName, onEvent);
        reject(signal.reason);
      };
      onEvent = (value) => {
        // An earlier listener in the same emit snapshot may have aborted.
        if (signal.aborted) return;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      };
      this.once(eventName, onEvent);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  toAsyncIterable(eventName, signal) {
    return new EventIterable(this, eventName, signal);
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
    if (eventName === undefined) throw new Error('Expected eventName');
    const event = this.#events.get(eventName);
    return event === undefined ? 0 : event.on.length;
  }

  eventNames() {
    const names = this.#events.keys();
    return Array.from(names);
  }
}

module.exports = { Emitter };
