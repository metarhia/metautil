'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { getEventListeners } = require('node:events');

const metautil = require('..');

test('Emitter basic functionality', async () => {
  const ee = new metautil.Emitter();
  let onCount = 0;
  let onceCount = 0;

  ee.on('eventA', (data) => {
    assert.strictEqual(data, 'value');
    onCount++;
  });

  ee.once('eventA', (data) => {
    assert.strictEqual(data, 'value');
    onceCount++;
  });

  await ee.emit('eventA', 'value');
  await ee.emit('eventA', 'value');

  assert.strictEqual(onCount, 2);
  assert.strictEqual(onceCount, 1);
  assert.strictEqual(ee.listenerCount('eventA'), 1);
  assert.strictEqual(ee.listenerCount('eventB'), 0);
});

test('Emitter add/remove listeners', async () => {
  const ee = new metautil.Emitter();
  let callCount = 0;
  const listener = () => {
    callCount++;
  };

  ee.on('eventB', listener);
  await ee.emit('eventB', 'data');
  assert.strictEqual(callCount, 1);

  assert.strictEqual(ee.listenerCount('eventB'), 1);
  ee.off('eventB', listener);
  assert.strictEqual(ee.listenerCount('eventB'), 0);

  await ee.emit('eventB', 'data');
  assert.strictEqual(callCount, 1);
});

test('Emitter clear listeners', async () => {
  const ee = new metautil.Emitter();
  let countC = 0;
  let countD = 0;

  ee.on('eventC', () => countC++);
  ee.on('eventD', () => countD++);

  assert.strictEqual(ee.listenerCount('eventC'), 1);
  assert.strictEqual(ee.listenerCount('eventD'), 1);

  ee.clear('eventC');
  assert.strictEqual(ee.listenerCount('eventC'), 0);
  assert.strictEqual(ee.listenerCount('eventD'), 1);

  ee.clear();
  assert.strictEqual(ee.listenerCount('eventD'), 0);
});

test('Emitter.toPromise', async () => {
  const ee = new metautil.Emitter();
  setTimeout(() => ee.emit('eventE', 'resolved'), 50);

  const result = await ee.toPromise('eventE');
  assert.strictEqual(result, 'resolved');
  assert.strictEqual(ee.listenerCount('eventE'), 0);
});

test('Emitter.toAsyncIterable basic', async () => {
  const ee = new metautil.Emitter();

  process.nextTick(async () => {
    await ee.emit('eventF', 'apple');
    await ee.emit('eventF', 'banana');
    await ee.emit('eventF', 'cherry');
  });

  const expectedValues = ['apple', 'banana', 'cherry'];
  for await (const value of ee.toAsyncIterable('eventF')) {
    assert.strictEqual(value, expectedValues.shift());
    if (!expectedValues.length) break;
  }

  assert.strictEqual(ee.listenerCount('eventF'), 0);
});

test('Emitter.toAsyncIterable with errors', async () => {
  const ee = new metautil.Emitter();
  const expectedError = new Error('Test error');

  process.nextTick(() => {
    ee.emit('error', expectedError);
    ee.emit('eventG', 'data');
  });

  let receivedError = null;
  try {
    for await (const item of ee.toAsyncIterable('eventG')) {
      assert.ok(item);
    }
  } catch (err) {
    receivedError = err;
  }

  assert.strictEqual(receivedError, expectedError);
  assert.strictEqual(ee.listenerCount('eventG'), 0);
  assert.strictEqual(ee.listenerCount('error'), 0);
});

test('Emitter handles multiple once()', async () => {
  const ee = new metautil.Emitter();
  let callCount = 0;

  ee.once('eventH', () => callCount++);
  ee.once('eventH', () => callCount++);

  await ee.emit('eventH', 'data');
  await ee.emit('eventH', 'data');

  assert.strictEqual(callCount, 2);
  assert.strictEqual(ee.listenerCount('eventH'), 0);
});

test('Emitter.toAsyncIterable throws inside loop', async () => {
  const ee = new metautil.Emitter();
  const testError = new Error('Loop error');
  const received = [];

  process.nextTick(() => {
    ee.emit('eventI', 1);
    ee.emit('eventI', 99);
  });

  let receivedError = null;
  try {
    for await (const value of ee.toAsyncIterable('eventI')) {
      received.push(value);
      if (value === 99) throw testError;
    }
  } catch (err) {
    receivedError = err;
  }

  assert.strictEqual(receivedError, testError);
  assert.deepStrictEqual(received, [1, 99]);
  assert.strictEqual(ee.listenerCount('eventI'), 0);
  assert.strictEqual(ee.listenerCount('error'), 0);
});

test('Emitter.toAsyncIterable iterator control', async () => {
  const ee = new metautil.Emitter();
  const iterable = ee.toAsyncIterable('eventJ');
  const iterator = iterable[Symbol.asyncIterator]();

  process.nextTick(async () => {
    await ee.emit('eventJ', 'first');
    await ee.emit('eventJ', 'second');
    iterator.return();
  });

  const first = await iterator.next();
  const second = await iterator.next();
  const third = await iterator.next();
  const results = [first, second, third];

  assert.deepStrictEqual(results, [
    { value: 'first', done: false },
    { value: 'second', done: false },
    { value: undefined, done: true },
  ]);

  const data = await iterator.next();
  assert.deepStrictEqual(data, { value: undefined, done: true });
});

test('Emitter does not allow duplicate listeners', () => {
  const ee = new metautil.Emitter();
  const listener = () => {};

  ee.on('eventK', listener);
  assert.throws(() => {
    ee.on('eventK', listener);
  }, /Duplicate listeners detected/);
});

test('Emitter emits async & sync listeners', async () => {
  const ee = new metautil.Emitter();
  const results = [];

  ee.on('eventL', (data) => results.push(`sync:${data}`));
  ee.on('eventL', async (data) => {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    results.push(`async:${data}`);
  });

  await ee.emit('eventL', 'valueL');
  assert.deepStrictEqual(results, ['sync:valueL', 'async:valueL']);
});

test('Emitter.toAsyncIterable stops manually', async () => {
  const ee = new metautil.Emitter();
  const iterator = ee.toAsyncIterable('eventM')[Symbol.asyncIterator]();

  process.nextTick(async () => {
    await ee.emit('eventM', 'data1');
    await ee.emit('eventM', 'data2');
    iterator.return();
    await ee.emit('eventM', 'data3'); // Should not be received
  });

  const first = await iterator.next();
  assert.deepStrictEqual(first, { value: 'data1', done: false });

  const second = await iterator.next();
  assert.deepStrictEqual(second, { value: 'data2', done: false });

  const third = await iterator.next();
  assert.deepStrictEqual(third, { value: undefined, done: true });

  assert.strictEqual(ee.listenerCount('eventM'), 0);
});

test('Emitter unhandled error', async () => {
  const ee = new metautil.Emitter();
  const cause = new Error('Test error');
  await assert.rejects(ee.emit('error', cause), (err) => err === cause);
});

test('Emitter once() cleanup', async () => {
  const ee = new metautil.Emitter();
  let callCount = 0;
  const handler = () => callCount++;

  ee.once('eventK', handler);
  assert.strictEqual(ee.listenerCount('eventK'), 1);

  await ee.emit('eventK', 'test');
  assert.strictEqual(callCount, 1);
  assert.strictEqual(ee.listenerCount('eventK'), 0);
});

test('Emitter off() removes once()', async () => {
  const ee = new metautil.Emitter();
  let count = 0;
  const listener = () => count++;

  ee.once('eventL', listener);
  ee.off('eventL', listener);
  await ee.emit('eventL');

  assert.strictEqual(count, 0);
  assert.strictEqual(ee.listenerCount('eventL'), 0);
});

test('Emitter calls listeners order', async () => {
  const ee = new metautil.Emitter();
  const results = [];

  const e1 = () => results.push(1);
  const e2 = () => results.push(2);
  const e3 = () => results.push(3);
  const e4 = () => results.push(4);
  const e5 = () => results.push(5);
  const e6 = () => results.push(6);

  ee.on('eventM', e1);
  ee.on('eventM', e2);
  ee.on('eventM', e3);
  ee.once('eventM', e4);
  ee.once('eventM', e5);
  ee.once('eventM', e6);
  ee.off('eventM', e2);
  ee.off('eventM', e5);

  await ee.emit('eventM');

  ee.once('eventM', e5);
  ee.on('eventM', e2);

  await ee.emit('eventM');

  assert.deepStrictEqual(results, [1, 3, 4, 6, 1, 3, 5, 2]);
});

test('Emitter off while emitting', async () => {
  const ee = new metautil.Emitter();
  let count = 0;

  const listener = () => {
    count++;
    ee.off('eventN', listener);
  };

  ee.on('eventN', listener);
  ee.on('eventN', () => count++);

  await ee.emit('eventN', 'data');
  assert.strictEqual(count, 2);
});

test('Emitter once with max listeners error', () => {
  const ee = new metautil.Emitter({ maxListeners: 2 });
  const eventName = 'eventO';

  ee.on(eventName, () => {});
  ee.on(eventName, () => {});

  assert.throws(
    () => ee.once(eventName, () => {}),
    /MaxListenersExceededWarning/,
  );
  assert.strictEqual(ee.listenerCount(eventName), 2);
  assert.deepStrictEqual(ee.eventNames(), [eventName]);
});

test('Emitter: recursive emit calls once listener once', async () => {
  const emitter = new metautil.Emitter();
  let count = 0;
  emitter.once('e', () => {
    count++;
    emitter.emit('e', 2);
  });
  await emitter.emit('e', 1);
  assert.strictEqual(count, 1);
});

test('Emitter: once removed before reentrant listener', async () => {
  const emitter = new metautil.Emitter();
  let onceCount = 0;
  let nested = false;
  emitter.once('e', () => {
    onceCount++;
  });
  emitter.on('e', () => {
    if (nested) return;
    nested = true;
    emitter.emit('e', 2);
  });
  await emitter.emit('e', 1);
  assert.strictEqual(onceCount, 1);
});

test('Emitter: add beyond maxListeners leaves state unchanged', () => {
  const emitter = new metautil.Emitter({ maxListeners: 1 });
  const first = () => {};
  emitter.on('e', first);
  assert.throws(() => {
    emitter.on('e', () => {});
  }, /MaxListenersExceededWarning/);
  assert.strictEqual(emitter.listenerCount('e'), 1);
  assert.deepStrictEqual(emitter.eventNames(), ['e']);
  assert.deepStrictEqual(emitter.listeners('e'), [first]);
});

test('Emitter: listeners returns snapshot', async () => {
  const emitter = new metautil.Emitter();
  const calls = [];
  const first = () => {
    calls.push('first');
  };
  const second = () => {
    calls.push('second');
  };
  emitter.on('e', first);
  emitter.on('e', second);
  const snapshot = emitter.listeners('e');
  snapshot.pop();
  snapshot.push(() => {
    calls.push('intruder');
  });
  await emitter.emit('e');
  assert.deepStrictEqual(calls, ['first', 'second']);
});

test('Emitter: mutations during emit use stable snapshot', async () => {
  const emitter = new metautil.Emitter();
  const calls = [];
  const onC = () => {
    calls.push('C');
  };
  const onB = () => {
    calls.push('B');
  };
  let added = false;
  const onA = () => {
    calls.push('A');
    emitter.off('e', onB);
    if (added) return;
    added = true;
    emitter.on('e', onC);
  };
  emitter.on('e', onA);
  emitter.on('e', onB);
  await emitter.emit('e', 1);
  assert.deepStrictEqual(calls, ['A', 'B']);
  await emitter.emit('e', 2);
  assert.deepStrictEqual(calls, ['A', 'B', 'A', 'C']);
});

test('Emitter: once async listener rejected still removed', async () => {
  const emitter = new metautil.Emitter();
  const sentinel = new Error('once failed');
  let count = 0;
  emitter.once('e', async () => {
    count++;
    throw sentinel;
  });
  await assert.rejects(emitter.emit('e'), (error) => error === sentinel);
  await emitter.emit('e');
  assert.strictEqual(count, 1);
  assert.strictEqual(emitter.listenerCount('e'), 0);
});

test('EventIterator: buffered burst is FIFO', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  emitter.emit('e', 1);
  emitter.emit('e', 2);
  emitter.emit('e', 3);
  assert.deepStrictEqual(await iterator.next(), { done: false, value: 1 });
  assert.deepStrictEqual(await iterator.next(), { done: false, value: 2 });
  assert.deepStrictEqual(await iterator.next(), { done: false, value: 3 });
});

test('EventIterator: pending reads are FIFO', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  const first = iterator.next();
  const second = iterator.next();
  const third = iterator.next();
  await emitter.emit('e', 1);
  await emitter.emit('e', 2);
  await emitter.emit('e', 3);
  assert.deepStrictEqual(await first, { done: false, value: 1 });
  assert.deepStrictEqual(await second, { done: false, value: 2 });
  assert.deepStrictEqual(await third, { done: false, value: 3 });
});

test('EventIterator: undefined is a value', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  emitter.emit('e', undefined);
  emitter.emit('e', 4);
  const first = await iterator.next();
  const second = await iterator.next();
  assert.strictEqual(first.done, false);
  assert.strictEqual(first.value, undefined);
  assert.strictEqual(second.value, 4);
});

test('EventIterator: two iterators receive independent sequences', async () => {
  const emitter = new metautil.Emitter();
  const first = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  const second = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  emitter.emit('e', 1);
  emitter.emit('e', 2);
  emitter.emit('e', 3);
  const read = async (iterator) => {
    const values = [];
    values.push((await iterator.next()).value);
    values.push((await iterator.next()).value);
    values.push((await iterator.next()).value);
    return values;
  };
  assert.deepStrictEqual(await read(first), [1, 2, 3]);
  assert.deepStrictEqual(await read(second), [1, 2, 3]);
});

test('EventIterator: return clears buffered values and listeners', async () => {
  const emitter = new metautil.Emitter();
  const before = emitter.listenerCount('e');
  const errorsBefore = emitter.listenerCount('error');
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  emitter.emit('e', 1);
  emitter.emit('e', 2);
  await iterator.return();
  const done = await iterator.next();
  assert.deepStrictEqual(done, { done: true, value: undefined });
  assert.strictEqual(emitter.listenerCount('e'), before);
  assert.strictEqual(emitter.listenerCount('error'), errorsBefore);
});

test('EventIterator: return settles pending readers', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  const first = iterator.next();
  const second = iterator.next();
  await iterator.return();
  assert.deepStrictEqual(await first, { done: true, value: undefined });
  assert.deepStrictEqual(await second, { done: true, value: undefined });
});

test('EventIterator: emitted error rejects waiting reader', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  const pending = iterator.next();
  const sentinel = new Error('boom');
  await emitter.emit('error', sentinel);
  await assert.rejects(pending, (error) => error === sentinel);
  const done = await iterator.next();
  assert.deepStrictEqual(done, { done: true, value: undefined });
  assert.strictEqual(emitter.listenerCount('e'), 0);
  assert.strictEqual(emitter.listenerCount('error'), 0);
});

test('EventIterator: slow consumer gets all events', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  for (let i = 1; i <= 1000; i++) emitter.emit('e', i);
  for (let i = 1; i <= 1000; i++) {
    const result = await iterator.next();
    assert.strictEqual(result.done, false);
    assert.strictEqual(result.value, i);
  }
});

test('EventIterator: no replay before subscription', async () => {
  const emitter = new metautil.Emitter();
  const iterable = emitter.toAsyncIterable('e');
  assert.strictEqual(emitter.listenerCount('e'), 0);
  await emitter.emit('e', 1);
  const iterator = iterable[Symbol.asyncIterator]();
  await emitter.emit('e', 2);
  assert.deepStrictEqual(await iterator.next(), { done: false, value: 2 });
});

test('EventIterator: iterator stops cleanly on for-await break', async () => {
  const emitter = new metautil.Emitter();
  const baseline = emitter.listenerCount('e');
  const errors = emitter.listenerCount('error');
  const iterable = emitter.toAsyncIterable('e');
  const received = [];
  setImmediate(() => {
    emitter.emit('e', 1);
    emitter.emit('e', 2);
  });
  for await (const value of iterable) {
    received.push(value);
    if (value === 2) break;
  }
  assert.deepStrictEqual(received, [1, 2]);
  assert.strictEqual(emitter.listenerCount('e'), baseline);
  assert.strictEqual(emitter.listenerCount('error'), errors);
});

test('Emitter: a synchronous throw does not skip other listeners', async () => {
  const emitter = new metautil.Emitter();
  const failure = new Error('Listener failed');
  const calls = [];
  emitter.on('data', () => {
    throw failure;
  });
  emitter.on('data', (value) => calls.push(value));
  await assert.rejects(emitter.emit('data', 1), (err) => err === failure);
  assert.deepStrictEqual(calls, [1]);
});

test('Emitter: emit waits for thenables', async () => {
  const emitter = new metautil.Emitter();
  let finished = false;
  emitter.on('data', () => 42);
  emitter.on('data', () => ({
    then(resolve) {
      finished = true;
      resolve('ok');
    },
  }));
  assert.strictEqual(await emitter.emit('data'), undefined);
  assert.strictEqual(finished, true);
});

test('EventIterator: buffered events precede errors', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('data')[Symbol.asyncIterator]();
  const cause = new Error('Disconnected');
  await emitter.emit('data', 1);
  await emitter.emit('error', cause);
  assert.deepStrictEqual(emitter.eventNames(), []);
  assert.deepStrictEqual(await iterator.next(), { value: 1, done: false });
  await assert.rejects(iterator.next(), (err) => err === cause);
  assert.strictEqual((await iterator.next()).done, true);
});

test('EventIterator: failed subscription rolls back the first listener', () => {
  const emitter = new metautil.Emitter({ maxListeners: 1 });
  emitter.on('error', () => {});
  const events = emitter.toAsyncIterable('data');
  assert.throws(() => events[Symbol.asyncIterator](), /MaxListeners/);
  assert.deepStrictEqual(emitter.eventNames(), ['error']);
});

test('EventIterator: error can itself be a data stream', async () => {
  const emitter = new metautil.Emitter({ maxListeners: 1 });
  const iterator = emitter.toAsyncIterable('error')[Symbol.asyncIterator]();
  const error = new Error('First');
  await emitter.emit('error', error);
  await emitter.emit('error', undefined);
  assert.strictEqual((await iterator.next()).value, error);
  assert.deepStrictEqual(await iterator.next(), {
    value: undefined,
    done: false,
  });
  await iterator.return();
  assert.deepStrictEqual(emitter.eventNames(), []);
});

test('EventIterator: throw rejects pending reads and detaches', async () => {
  const emitter = new metautil.Emitter();
  const iterator = emitter.toAsyncIterable('data')[Symbol.asyncIterator]();
  const failure = new Error('Stopped');
  const results = await Promise.allSettled([
    iterator.next(),
    iterator.next(),
    iterator.throw(failure),
  ]);
  for (const result of results) {
    assert.strictEqual(result.status, 'rejected');
    assert.strictEqual(result.reason, failure);
  }
  assert.deepStrictEqual(emitter.eventNames(), []);
  assert.strictEqual((await iterator.next()).done, true);
});

test('Emitter: abort detaches toPromise and keeps its reason', async () => {
  const ee = new metautil.Emitter();
  const ac = new AbortController();
  const reason = { closed: true };
  const wait = ee.toPromise('drain', ac.signal);
  assert.strictEqual(ee.listenerCount('drain'), 1);
  ac.abort(reason);
  assert.strictEqual(ee.listenerCount('drain'), 0);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
  await ee.emit('drain');
  await assert.rejects(wait, (error) => error === reason);
  const late = ee.toPromise('drain', ac.signal);
  assert.deepStrictEqual(ee.eventNames(), []);
  await assert.rejects(late, (error) => error === reason);
});

test('Emitter: event and abort in the same snapshot', async () => {
  for (const first of ['event', 'abort']) {
    const ac = new AbortController();
    const ee = new metautil.Emitter();
    const abort = () => ac.abort(null);
    if (first === 'abort') ee.once('close', abort);
    const wait = ee.toPromise('close', ac.signal);
    if (first === 'event') ee.once('close', abort);
    await ee.emit('close', 42);
    if (first === 'abort') await assert.rejects(wait, (err) => err === null);
    else assert.strictEqual(await wait, 42);
    assert.deepStrictEqual(ee.eventNames(), []);
    assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
  }
});

test('Emitter: toPromise cleanup on emit or failed subscription', async () => {
  const ee = new metautil.Emitter({ maxListeners: 1 });
  const { signal } = new AbortController();
  const wait = ee.toPromise('data', signal);
  await assert.rejects(ee.toPromise('data', signal), /MaxListeners/);
  assert.strictEqual(getEventListeners(signal, 'abort').length, 1);
  await ee.emit('data', 1);
  assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
  assert.strictEqual(await wait, 1);
});

test('EventIterator: abort drops buffers and rejects readers', async () => {
  const ee = new metautil.Emitter();
  const ac = new AbortController();
  const data = ee.toAsyncIterable('data', ac.signal);
  const first = data[Symbol.asyncIterator]();
  const second = data[Symbol.asyncIterator]();
  await ee.emit('data', 1);
  assert.strictEqual((await first.next()).value, 1);
  const pending = [first.next(), first.next()];
  const reason = new Error('shutdown');
  ac.abort(reason);
  assert.deepStrictEqual(ee.eventNames(), []);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
  const late = data[Symbol.asyncIterator]();
  assert.deepStrictEqual(ee.eventNames(), []);
  for (const wait of [...pending, second.next(), late.next()]) {
    await assert.rejects(wait, (err) => err === reason);
  }
  for (const it of [first, second, late]) {
    assert.strictEqual((await it.next()).done, true);
  }
});

test('EventIterator: every close path removes abort listeners', async () => {
  const ee = new metautil.Emitter();
  const { signal } = new AbortController();
  const open = (name) =>
    ee.toAsyncIterable(name, signal)[Symbol.asyncIterator]();
  await open('error').return();
  assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
  await assert.rejects(open('data').throw(new Error('fail')), /fail/);
  assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
  const it = open('data');
  await ee.emit('error', new Error('source'));
  assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
  await assert.rejects(it.next(), /source/);
  assert.deepStrictEqual(ee.eventNames(), []);
});
