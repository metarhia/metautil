'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert');

const metautil = require('..');
const { toBool, timeout, delay, timeoutify } = metautil;
const { throttle, debounce } = metautil;

test('Async: toBool', async () => {
  const success = await Promise.resolve('success').then(...toBool);
  assert.strictEqual(success, true);
  const rejected = await Promise.reject(new Error('Ups')).then(...toBool);
  assert.strictEqual(rejected, false);
});

const TIMEOUT_ERROR = { code: 'ETIMEOUT', message: 'Timeout of 10ms reached' };

test('Async: Abortable timeout', async () => {
  await assert.rejects(timeout(10), TIMEOUT_ERROR);
  const ac = new AbortController();
  setTimeout(() => {
    ac.abort();
  }, 10);
  await assert.rejects(
    timeout(100, ac.signal),
    (err) => err === ac.signal.reason,
  );
});

test('Async: Already aborted timeout', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    timeout(100, ac.signal),
    (err) => err === ac.signal.reason,
  );
});

test('Async: Abortable delay', async () => {
  assert.strictEqual(await delay(10), undefined);
  const ac = new AbortController();
  setTimeout(() => {
    ac.abort();
  }, 10);
  await assert.rejects(
    delay(100, ac.signal),
    (err) => err === ac.signal.reason,
  );
});

test('Async: Already aborted delay', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    delay(100, ac.signal),
    (err) => err === ac.signal.reason,
  );
});

test('Async: cancellation preserves the original reason', async () => {
  const ac = new AbortController();
  const reason = new Error('Collector failed');
  const pending = delay(1000, ac.signal);
  ac.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
  await assert.rejects(timeout(1000, ac.signal), (error) => error === reason);
});

test('Async: timeoutify', async () => {
  await assert.rejects(timeoutify(delay(1000), 10), TIMEOUT_ERROR);
  assert.strictEqual(await timeoutify(delay(10), 1000), undefined);
});

test('Async: throttle leading call', () => {
  const calls = [];
  const { fn: throttled, cancel } = throttle((...args) => {
    calls.push(args);
  }, 50);

  throttled('a');
  throttled('b');
  throttled('c');

  assert.deepStrictEqual(calls, [['a']]);
  cancel();
});

test('Async: throttle trailing with latest args', async () => {
  const calls = [];
  const { fn: throttled, cancel } = throttle((...args) => {
    calls.push(args);
  }, 20);

  throttled(1);
  throttled(2);
  throttled(3);
  assert.deepStrictEqual(calls, [[1]]);

  await delay(30);
  assert.deepStrictEqual(calls, [[1], [3]]);
  cancel();
});

test('Async: throttle single call has no trailing', async () => {
  let count = 0;
  const { fn: throttled, cancel } = throttle(() => {
    count++;
  }, 20);

  throttled();
  assert.strictEqual(count, 1);
  await delay(30);
  assert.strictEqual(count, 1);
  cancel();
});

test('Async: throttle cancel drops trailing', async () => {
  let count = 0;
  const { fn: throttled, cancel } = throttle(() => {
    count++;
  }, 20);

  throttled();
  throttled();
  assert.strictEqual(count, 1);
  cancel();
  await delay(30);
  assert.strictEqual(count, 1);
});

test('Async: throttle continuous windows', async () => {
  const calls = [];
  const { fn: throttled, cancel } = throttle((...args) => {
    calls.push(args);
  }, 20);

  throttled('a');
  throttled('b');
  await delay(30);
  await delay(30);
  throttled('c');
  throttled('d');
  await delay(30);
  assert.deepStrictEqual(calls, [['a'], ['b'], ['c'], ['d']]);
  cancel();
});

test('Async: throttle flush', () => {
  const calls = [];
  const {
    fn: throttled,
    flush,
    cancel,
  } = throttle((...args) => {
    calls.push(args);
  }, 50);

  flush();
  assert.deepStrictEqual(calls, []);

  throttled(1);
  throttled(2);
  assert.deepStrictEqual(calls, [[1]]);
  flush();
  assert.deepStrictEqual(calls, [[1], [2]]);
  flush();
  assert.deepStrictEqual(calls, [[1], [2]]);
  cancel();
});

test('Async: debounce waits for quiet period', async () => {
  const calls = [];
  const { fn: debounced, cancel } = debounce((...args) => {
    calls.push(args);
  }, 20);

  debounced(1);
  debounced(2);
  debounced(3);
  assert.deepStrictEqual(calls, []);

  await delay(30);
  assert.deepStrictEqual(calls, [[3]]);
  cancel();
});

test('Async: debounce cancel prevents call', async () => {
  let count = 0;
  const { fn: debounced, cancel } = debounce(() => {
    count++;
  }, 20);

  debounced();
  cancel();
  await delay(30);
  assert.strictEqual(count, 0);
});

test('Async: debounce flush', () => {
  const calls = [];
  const {
    fn: debounced,
    flush,
    cancel,
  } = debounce((...args) => {
    calls.push(args);
  }, 50);

  flush();
  assert.deepStrictEqual(calls, []);

  debounced(1);
  debounced(2);
  assert.deepStrictEqual(calls, []);
  flush();
  assert.deepStrictEqual(calls, [[2]]);
  flush();
  assert.deepStrictEqual(calls, [[2]]);
  cancel();
});

test('Async: debounce resets quiet period', async () => {
  const calls = [];
  const { fn: debounced, cancel } = debounce((...args) => {
    calls.push(args);
  }, 40);

  debounced(1);
  await delay(20);
  debounced(2);
  await delay(20);
  assert.deepStrictEqual(calls, []);
  await delay(30);
  assert.deepStrictEqual(calls, [[2]]);
  cancel();
});

const countSignal = () => {
  const listeners = [];
  return {
    aborted: false,
    reason: new DOMException('Stopped', 'AbortError'),
    adds: 0,
    removes: 0,
    addEventListener(name, fn) {
      if (name !== 'abort') return;
      this.adds++;
      listeners.push(fn);
    },
    removeEventListener(name, fn) {
      if (name !== 'abort') return;
      this.removes++;
      const index = listeners.indexOf(fn);
      if (index !== -1) listeners.splice(index, 1);
    },
    abort() {
      this.aborted = true;
      const pending = listeners.slice();
      for (let i = 0; i < pending.length; i++) pending[i]();
    },
    listenerCount() {
      return listeners.length;
    },
  };
};

test('Async: timeoutify fulfills value', async () => {
  assert.strictEqual(await timeoutify(Promise.resolve(42), 100), 42);
});

test('Async: timeoutify returns original rejection', async () => {
  const sentinel = new Error('sentinel');
  await assert.rejects(timeoutify(Promise.reject(sentinel), 100), (error) => {
    assert.strictEqual(error, sentinel);
    return true;
  });
});

test('Async: timeoutify reports ETIMEOUT', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const pending = timeoutify(new Promise(() => {}), 20);
  const captured = pending.then(
    () => null,
    (error) => error,
  );
  t.mock.timers.tick(20);
  const error = await captured;
  assert.strictEqual(error.code, 'ETIMEOUT');
  assert.strictEqual(error.message, 'Timeout of 20ms reached');
  t.mock.timers.reset();
});

test('Async: timeoutify settlement wins race', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  let settled = 0;
  const wrapped = timeoutify(Promise.resolve(7), 10);
  wrapped.then(
    () => {
      settled++;
    },
    () => {
      settled++;
    },
  );
  assert.strictEqual(await wrapped, 7);
  t.mock.timers.tick(1000);
  await Promise.resolve();
  assert.strictEqual(settled, 1);
  t.mock.timers.reset();
});

test('Async: timeoutify no unhandledRejection', () => {
  const fixture = path.join(__dirname, '../fixtures/timeoutify-rejection.js');
  const result = spawnSync(
    process.execPath,
    ['--unhandled-rejections=strict', fixture],
    { encoding: 'utf8' },
  );
  assert.strictEqual(result.status, 0);
  assert.strictEqual(result.stderr, '');
});

test('Async: delay abort and timeout abort remove listeners', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const already = countSignal();
  already.aborted = true;
  await assert.rejects(delay(10, already), { name: 'AbortError' });
  assert.strictEqual(already.adds, 0);

  const aborted = countSignal();
  const aborting = delay(100, aborted);
  const abortResult = aborting.then(
    () => null,
    (error) => error,
  );
  aborted.abort();
  assert.strictEqual((await abortResult).name, 'AbortError');
  assert.strictEqual(aborted.listenerCount(), 0);

  const elapsed = countSignal();
  const done = delay(10, elapsed);
  t.mock.timers.tick(10);
  await done;
  assert.strictEqual(elapsed.listenerCount(), 0);
  elapsed.abort();
  await Promise.resolve();

  const timedOut = countSignal();
  const timeoutResult = timeout(10, timedOut).then(
    () => null,
    (error) => error,
  );
  t.mock.timers.tick(10);
  assert.strictEqual((await timeoutResult).code, 'ETIMEOUT');
  assert.strictEqual(timedOut.listenerCount(), 0);
  t.mock.timers.reset();
});

test('Async: throttle queues calls made inside the callback', (t) => {
  t.mock.timers.enable(['setTimeout']);
  const calls = [];
  const control = throttle((value) => {
    calls.push(value);
    if (value === 1) control.fn(2);
    else control.cancel();
  }, 10);
  control.fn(1);
  assert.deepStrictEqual(calls, [1]);
  t.mock.timers.tick(10);
  assert.deepStrictEqual(calls, [1, 2]);
  control.fn(3);
  assert.deepStrictEqual(calls, [1, 2, 3]);
});

test('Async: debounce preserves new work scheduled by the callback', (t) => {
  t.mock.timers.enable(['setTimeout']);
  const calls = [];
  const control = debounce((value) => {
    calls.push(value);
    if (value === 1) control.fn(2);
  }, 10);
  control.fn(1);
  control.flush();
  assert.deepStrictEqual(calls, [1]);
  t.mock.timers.tick(10);
  assert.deepStrictEqual(calls, [1, 2]);
});

test('Async: timeoutify handles a throwing then getter', async () => {
  const source = {
    get then() {
      throw new Error('Bad source');
    },
  };
  await assert.rejects(timeoutify(source, 20), /Bad source/);
});
