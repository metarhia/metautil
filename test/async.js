'use strict';

const { spawnSync } = require('node:child_process');
const { EventEmitter, getEventListeners, once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert');

const { trackTimers } = require('../fixtures/timers.js');
const metautil = require('..');
const { toBool, timeout, delay, timeoutify, until } = metautil;
const { untilAborted, anySignal } = metautil;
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

const MAX_DURATION = 2147483647;
const INVALID_DURATIONS = [
  -1,
  0.5,
  NaN,
  Infinity,
  MAX_DURATION + 1,
  '10',
  null,
];

const turn = () => new Promise((resolve) => void setImmediate(resolve));

// Drives `until` step by step: timers fire by hand and the clock is a number.
const fakeClock = (t) => {
  const clock = { now: 1000, timers: trackTimers(t), delays: [] };
  t.mock.method(performance, 'now', () => clock.now);
  clock.advance = async (msec) => {
    assert.strictEqual(clock.timers.size, 1);
    const [timer] = clock.timers;
    clock.delays.push(timer.delay);
    clock.now += msec;
    timer.fire();
    await turn();
  };
  return clock;
};

const settlement = (promise) => {
  const state = { settled: false, value: undefined, error: undefined };
  promise.then(
    (value) => {
      state.settled = true;
      state.value = value;
    },
    (error) => {
      state.settled = true;
      state.error = error;
    },
  );
  return state;
};

test('Async: until returns the first truthy value at once', async (t) => {
  const timers = trackTimers(t);
  const value = { ready: true };
  let calls = 0;
  const found = await until(() => {
    calls++;
    return value;
  }, 1000);
  assert.strictEqual(found, value);
  assert.strictEqual(calls, 1);
  assert.strictEqual(await until(() => 'text', 0), 'text');
  assert.strictEqual(await until(() => 42, MAX_DURATION), 42);
  assert.strictEqual(timers.size, 0);
});

test('Async: until awaits an async probe', async () => {
  const value = ['row'];
  let calls = 0;
  const probe = async () => {
    await delay(1);
    return ++calls < 3 ? null : value;
  };
  assert.strictEqual(await until(probe, 1000, { interval: 1 }), value);
  assert.strictEqual(calls, 3);
  const thenable = { then: (resolve) => void resolve('thenable') };
  assert.strictEqual(await until(() => thenable, 1000), 'thenable');
});

test('Async: until polls until the probe is truthy', async () => {
  const results = [0, '', null, undefined, false, NaN, 'done'];
  let calls = 0;
  const found = await until(() => results[calls++], 1000, { interval: 1 });
  assert.strictEqual(found, 'done');
  assert.strictEqual(calls, results.length);
});

test('Async: until waits for the interval between probes', async (t) => {
  const clock = fakeClock(t);
  let calls = 0;
  const probe = () => ++calls === 4;
  const byDefault = settlement(until(probe, 1000));
  await turn();
  await clock.advance(10);
  await clock.advance(10);
  assert.strictEqual(byDefault.settled, false);
  await clock.advance(10);
  assert.strictEqual(byDefault.value, true);
  assert.deepStrictEqual(clock.delays, [10, 10, 10]);

  calls = 0;
  clock.delays.length = 0;
  const custom = settlement(until(probe, 1000, { interval: 3 }));
  await turn();
  for (let i = 0; i < 3; i++) await clock.advance(3);
  assert.strictEqual(custom.value, true);
  assert.deepStrictEqual(clock.delays, [3, 3, 3]);
  assert.strictEqual(clock.timers.size, 0);
});

test('Async: until rejects with the timeout error', async () => {
  let calls = 0;
  const started = performance.now();
  const pending = until(() => void calls++, 20, { interval: 3 });
  const error = await pending.then(
    () => null,
    (reason) => reason,
  );
  const elapsed = performance.now() - started;
  assert.ok(error instanceof metautil.Error);
  assert.strictEqual(error.code, 'ETIMEOUT');
  assert.strictEqual(error.message, 'Timeout of 20ms reached');
  assert.ok(elapsed >= 20, `Rejected after ${elapsed}ms`);
  assert.ok(calls > 1);
  const expected = await timeout(20).catch((reason) => reason);
  assert.strictEqual(error.name, expected.name);
  assert.strictEqual(error.message, expected.message);
  assert.strictEqual(error.code, expected.code);
});

test('Async: until with a zero deadline probes exactly once', async (t) => {
  const timers = trackTimers(t);
  let calls = 0;
  await assert.rejects(
    until(() => void calls++, 0),
    { code: 'ETIMEOUT', message: 'Timeout of 0ms reached' },
  );
  assert.strictEqual(calls, 1);
  assert.strictEqual(timers.size, 0);
});

test('Async: until probes for the last time at the deadline', async (t) => {
  const clock = fakeClock(t);
  const deadline = clock.now + 25;
  const times = [];
  const probe = () => {
    times.push(clock.now - 1000);
    return clock.now >= deadline ? 'late' : null;
  };
  const found = settlement(until(probe, 25, { interval: 10 }));
  await turn();
  await clock.advance(10);
  await clock.advance(10.5);
  // The timer may fire early: the next wait covers what is left.
  await clock.advance(4);
  assert.strictEqual(found.settled, false);
  await clock.advance(0.5);
  assert.strictEqual(found.value, 'late');
  assert.deepStrictEqual(times, [0, 10, 20.5, 24.5, 25]);
  assert.deepStrictEqual(clock.delays, [10, 10, 5, 1]);
  assert.strictEqual(clock.timers.size, 0);
});

test('Async: until rejects only after a probe at the deadline', async (t) => {
  const clock = fakeClock(t);
  let calls = 0;
  const failed = settlement(until(() => void calls++, 7, { interval: 5 }));
  await turn();
  await clock.advance(5);
  assert.strictEqual(calls, 2);
  assert.strictEqual(failed.settled, false);
  await clock.advance(2);
  assert.strictEqual(calls, 3);
  assert.strictEqual(failed.error.code, 'ETIMEOUT');
  assert.strictEqual(failed.error.message, 'Timeout of 7ms reached');
  assert.deepStrictEqual(clock.delays, [5, 2]);
  assert.strictEqual(clock.timers.size, 0);
});

test('Async: until ignores wall-clock changes', async (t) => {
  let wall = Date.now();
  t.mock.method(Date, 'now', () => (wall += 86400000));
  let calls = 0;
  const found = await until(() => ++calls === 3, 1000, { interval: 1 });
  assert.strictEqual(found, true);
  const started = performance.now();
  await assert.rejects(
    until(() => false, 5, { interval: 1 }),
    {
      code: 'ETIMEOUT',
    },
  );
  assert.ok(performance.now() - started >= 5);
});

test('Async: until rejects invalid msec and interval', async (t) => {
  const timers = trackTimers(t);
  let calls = 0;
  const probe = () => void calls++;
  for (const msec of [...INVALID_DURATIONS, undefined]) {
    await assert.rejects(until(probe, msec), {
      name: 'TypeError',
      message: 'msec must be an integer from 0 to 2147483647 ms',
    });
  }
  for (const interval of INVALID_DURATIONS) {
    await assert.rejects(until(probe, 100, { interval }), {
      name: 'TypeError',
      message: 'interval must be an integer from 0 to 2147483647 ms',
    });
  }
  assert.strictEqual(calls, 0);
  assert.strictEqual(timers.size, 0);
});

test('Async: until accepts a zero interval', async () => {
  let calls = 0;
  const found = await until(() => ++calls === 3, 1000, { interval: 0 });
  assert.strictEqual(found, true);
});

test('Async: until rejects with the probe error at once', async (t) => {
  const timers = trackTimers(t);
  const sentinel = new Error('Probe failed');
  let calls = 0;
  const throwing = () => {
    calls++;
    throw sentinel;
  };
  const rejecting = async () => {
    calls++;
    throw sentinel;
  };
  await assert.rejects(until(throwing, 1000), (error) => error === sentinel);
  await assert.rejects(until(rejecting, 1000), (error) => error === sentinel);
  assert.strictEqual(calls, 2);
  await assert.rejects(until(null, 1000), TypeError);
  assert.strictEqual(timers.size, 0);
});

test('Async: until does not probe for an aborted signal', async (t) => {
  const timers = trackTimers(t);
  const reason = new Error('Stopped');
  const signal = AbortSignal.abort(reason);
  let calls = 0;
  const probe = () => ++calls;
  await assert.rejects(until(probe, 1000, { signal }), (e) => e === reason);
  await assert.rejects(until(probe, -1, { signal }), (e) => e === reason);
  assert.strictEqual(calls, 0);
  assert.strictEqual(timers.size, 0);
});

test('Async: until abort during a wait rejects at once', async (t) => {
  const timers = trackTimers(t);
  const ac = new AbortController();
  const reason = new Error('Stopped');
  let calls = 0;
  const pending = settlement(
    until(() => void calls++, 1000, { signal: ac.signal }),
  );
  await turn();
  assert.strictEqual(timers.size, 1);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 1);
  ac.abort(reason);
  await turn();
  assert.strictEqual(pending.error, reason);
  assert.strictEqual(calls, 1);
  assert.strictEqual(timers.size, 0);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
});

test('Async: until leaves no abort listener after it settles', async () => {
  const ac = new AbortController();
  const options = { interval: 1, signal: ac.signal };
  let calls = 0;
  assert.strictEqual(await until(() => ++calls === 3, 1000, options), true);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
  await assert.rejects(
    until(() => false, 3, options),
    { code: 'ETIMEOUT' },
  );
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);
});

test('Async: until abort during a probe rejects when it settles', async (t) => {
  const timers = trackTimers(t);
  const ac = new AbortController();
  const reason = new Error('Stopped');
  let calls = 0;
  let finish = null;
  const probe = () => {
    calls++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const pending = settlement(until(probe, 1000, { signal: ac.signal }));
  await turn();
  ac.abort(reason);
  await turn();
  assert.strictEqual(pending.settled, false);
  finish('ready');
  await turn();
  assert.strictEqual(pending.error, reason);
  assert.strictEqual(calls, 1);
  assert.strictEqual(timers.size, 0);
});

test('Async: until prefers the abort reason to a probe error', async () => {
  const reason = new Error('Stopped');
  const probes = [
    ({ signal }) => once(new EventEmitter(), 'ready', { signal }),
    (ac) => {
      ac.abort(reason);
      throw new Error('Probe failed');
    },
  ];
  for (const probe of probes) {
    const ac = new AbortController();
    const { signal } = ac;
    const pending = until(() => probe(ac), 1000, { signal });
    ac.abort(reason);
    await assert.rejects(pending, (error) => error === reason);
  }
});

test('Async: until never overlaps slow async probes', async () => {
  let active = 0;
  let peak = 0;
  let calls = 0;
  const probe = async () => {
    active++;
    peak = Math.max(peak, active);
    await delay(3);
    active--;
    return ++calls === 4;
  };
  assert.strictEqual(await until(probe, 1000, { interval: 1 }), true);
  assert.strictEqual(calls, 4);
  assert.strictEqual(peak, 1);
  assert.strictEqual(active, 0);
});

test('Async: untilAborted without a signal resolves the task', async () => {
  const task = Promise.resolve('value');
  assert.strictEqual(untilAborted(task), task);
  assert.strictEqual(untilAborted(task, null), task);
  assert.strictEqual(untilAborted(task, undefined), task);
  assert.strictEqual(await untilAborted('plain'), 'plain');
  assert.strictEqual(await untilAborted(undefined, null), undefined);
  const sentinel = new Error('sentinel');
  await assert.rejects(
    untilAborted(Promise.reject(sentinel)),
    (error) => error === sentinel,
  );
});

test('Async: untilAborted settles like the task', async () => {
  const { signal } = new AbortController();
  const value = { id: 1 };
  assert.strictEqual(await untilAborted(Promise.resolve(value), signal), value);
  assert.strictEqual(await untilAborted(delay(1), signal), undefined);
  const sentinel = new Error('sentinel');
  await assert.rejects(
    untilAborted(Promise.reject(sentinel), signal),
    (error) => error === sentinel,
  );
  await assert.rejects(untilAborted(timeout(1), signal), { code: 'ETIMEOUT' });
});

test('Async: untilAborted accepts values and thenables', async () => {
  const { signal } = new AbortController();
  assert.strictEqual(await untilAborted(42, signal), 42);
  assert.strictEqual(await untilAborted(null, signal), null);
  const thenable = { then: (resolve) => void resolve('thenable') };
  assert.strictEqual(await untilAborted(thenable, signal), 'thenable');
  const source = {
    get then() {
      throw new Error('Bad source');
    },
  };
  await assert.rejects(untilAborted(source, signal), /Bad source/);
  assert.strictEqual(getEventListeners(signal, 'abort').length, 0);
});

test('Async: untilAborted rejects at once when already aborted', async () => {
  const reason = new Error('Stopped');
  const custom = AbortSignal.abort(reason);
  await assert.rejects(
    untilAborted(new Promise(() => {}), custom),
    (error) => error === reason,
  );
  await assert.rejects(
    untilAborted(Promise.resolve('value'), custom),
    (error) => error === reason,
  );
  await assert.rejects(untilAborted('plain', custom), (e) => e === reason);

  const byDefault = AbortSignal.abort();
  await assert.rejects(untilAborted(new Promise(() => {}), byDefault), {
    name: 'AbortError',
  });
  await assert.rejects(
    untilAborted(Promise.resolve('value'), byDefault),
    (error) => error === byDefault.reason,
  );

  const stub = countSignal();
  stub.aborted = true;
  await assert.rejects(untilAborted(Promise.resolve(1), stub), {
    name: 'AbortError',
  });
  assert.strictEqual(stub.adds, 0);
});

test('Async: untilAborted rejects when the signal aborts', async () => {
  const ac = new AbortController();
  const reason = new Error('Stopped');
  const pending = settlement(untilAborted(new Promise(() => {}), ac.signal));
  await turn();
  assert.strictEqual(pending.settled, false);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 1);
  ac.abort(reason);
  await turn();
  assert.strictEqual(pending.error, reason);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);

  const other = new AbortController();
  const stopped = untilAborted(delay(1000, other.signal), other.signal);
  other.abort();
  await assert.rejects(stopped, (error) => error === other.signal.reason);
  assert.strictEqual(other.signal.reason.name, 'AbortError');
});

test('Async: untilAborted removes the listener on settle', async () => {
  const ac = new AbortController();
  let fulfill = null;
  const task = new Promise((resolve) => {
    fulfill = resolve;
  });
  const pending = untilAborted(task, ac.signal);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 1);
  fulfill('done');
  assert.strictEqual(await pending, 'done');
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);

  const sentinel = new Error('sentinel');
  let fail = null;
  const failing = new Promise((resolve, reject) => {
    fail = reject;
  });
  const rejected = untilAborted(failing, ac.signal);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 1);
  fail(sentinel);
  await assert.rejects(rejected, (error) => error === sentinel);
  assert.strictEqual(getEventListeners(ac.signal, 'abort').length, 0);

  // A late abort changes nothing.
  ac.abort();
  assert.strictEqual(await pending, 'done');

  const stub = countSignal();
  const stubbed = untilAborted(new Promise(() => {}), stub);
  assert.strictEqual(stub.listenerCount(), 1);
  stub.abort();
  await assert.rejects(stubbed, { name: 'AbortError' });
  assert.strictEqual(stub.adds, 1);
  assert.strictEqual(stub.listenerCount(), 0);
});

test('Async: untilAborted ignores a late task result', async () => {
  const ac = new AbortController();
  const reason = new Error('Stopped');
  let fulfill = null;
  const task = new Promise((resolve) => {
    fulfill = resolve;
  });
  const pending = settlement(untilAborted(task, ac.signal));
  ac.abort(reason);
  fulfill('late');
  await turn();
  assert.strictEqual(pending.error, reason);
  assert.strictEqual(pending.value, undefined);
  assert.strictEqual(await task, 'late');
});

test('Async: untilAborted no unhandledRejection', () => {
  const fixture = path.join(
    __dirname,
    '../fixtures/until-aborted-rejection.js',
  );
  const result = spawnSync(
    process.execPath,
    ['--unhandled-rejections=strict', fixture],
    { encoding: 'utf8' },
  );
  assert.strictEqual(result.status, 0);
  assert.strictEqual(result.stderr, '');
});

test('Async: an invalid signal gives a single rejection', async (t) => {
  const timers = trackTimers(t);
  const unhandled = [];
  const onUnhandled = (error) => void unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const signal = new AbortController();
  const expected = { name: 'TypeError', message: /addEventListener/ };
  await assert.rejects(untilAborted(Promise.resolve(1), signal), expected);
  const failed = Promise.reject(new Error('Task failed'));
  await assert.rejects(untilAborted(failed, signal), expected);
  await assert.rejects(delay(10, signal), expected);
  await assert.rejects(timeout(10, signal), expected);
  await assert.rejects(
    until(() => false, 10, { signal }),
    expected,
  );
  await turn();
  assert.strictEqual(unhandled.length, 0);
  assert.strictEqual(timers.size, 0);
});

const withoutNativeAny = (fn) => {
  const descriptor = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
  AbortSignal.any = undefined;
  try {
    return fn();
  } finally {
    if (descriptor) Object.defineProperty(AbortSignal, 'any', descriptor);
    else delete AbortSignal.any;
  }
};

const listeners = (signal) => getEventListeners(signal, 'abort').length;

// The same contract holds with and without the native AbortSignal.any.
const checkCombinedSignal = () => {
  const first = new AbortController();
  const second = new AbortController();
  const signal = anySignal(first.signal, null, second.signal, first.signal);
  assert.ok(signal instanceof AbortSignal);
  assert.notStrictEqual(signal, first.signal);
  assert.notStrictEqual(signal, second.signal);
  assert.strictEqual(signal.aborted, false);
  let events = 0;
  signal.addEventListener('abort', () => void events++);
  const reason = new Error('Second stopped');
  second.abort(reason);
  assert.strictEqual(signal.aborted, true);
  assert.strictEqual(signal.reason, reason);
  assert.strictEqual(events, 1);
  assert.strictEqual(first.signal.aborted, false);
  first.abort(new Error('First stopped later'));
  assert.strictEqual(signal.reason, reason);
  assert.strictEqual(events, 1);

  const byDefault = new AbortController();
  const other = new AbortController();
  const third = new AbortController();
  const triple = anySignal(other.signal, byDefault.signal, third.signal);
  byDefault.abort();
  assert.strictEqual(triple.aborted, true);
  assert.strictEqual(triple.reason, byDefault.signal.reason);
  assert.strictEqual(triple.reason.name, 'AbortError');

  const earlier = new Error('Earlier argument');
  const later = new Error('Later argument');
  const pending = new AbortController();
  const aborted = anySignal(
    pending.signal,
    AbortSignal.abort(earlier),
    AbortSignal.abort(later),
  );
  assert.notStrictEqual(aborted, pending.signal);
  assert.strictEqual(aborted.aborted, true);
  assert.strictEqual(aborted.reason, earlier);
  assert.strictEqual(listeners(pending.signal), 0);
};

test('Async: anySignal returns undefined without signals', () => {
  assert.strictEqual(anySignal(), undefined);
  assert.strictEqual(anySignal(null), undefined);
  assert.strictEqual(anySignal(undefined), undefined);
  assert.strictEqual(anySignal(null, undefined, null), undefined);
});

test('Async: anySignal returns a single signal itself', (t) => {
  const { signal } = new AbortController();
  const aborted = AbortSignal.abort(new Error('Stopped'));
  const calls = [];
  if (typeof AbortSignal.any === 'function') {
    t.mock.method(AbortSignal, 'any', (signals) => void calls.push(signals));
  }
  assert.strictEqual(anySignal(signal), signal);
  assert.strictEqual(anySignal(null, signal, undefined), signal);
  assert.strictEqual(anySignal(undefined, null, signal), signal);
  assert.strictEqual(anySignal(aborted), aborted);
  assert.strictEqual(anySignal(signal, signal), signal);
  assert.strictEqual(
    anySignal(signal, null, signal, undefined, signal),
    signal,
  );
  assert.strictEqual(listeners(signal), 0);
  assert.deepStrictEqual(calls, []);
});

test('Async: anySignal aborts with the first reason', () => {
  checkCombinedSignal();
});

test('Async: anySignal uses the native AbortSignal.any', (t) => {
  if (typeof AbortSignal.any !== 'function') return void t.skip('No native');
  const first = new AbortController();
  const second = new AbortController();
  const any = t.mock.method(AbortSignal, 'any');
  const signal = anySignal(first.signal, second.signal, null, first.signal);
  assert.strictEqual(any.mock.callCount(), 1);
  const [sources] = any.mock.calls[0].arguments;
  assert.deepStrictEqual(sources, [first.signal, second.signal]);
  assert.strictEqual(signal, any.mock.calls[0].result);
  assert.strictEqual(listeners(first.signal), 0);
  assert.strictEqual(listeners(second.signal), 0);
});

test('Async: anySignal rejects values that are not signals', () => {
  const { signal } = new AbortController();
  const junk = [{}, 'signal', 0, false, '', new AbortController(), () => {}];
  junk.push(countSignal(), new EventTarget());
  for (const value of junk) {
    const expected = { name: 'TypeError', message: /must be an AbortSignal/ };
    assert.throws(() => anySignal(value), expected);
    assert.throws(() => anySignal(signal, value), expected);
    assert.throws(() => anySignal(null, signal, signal, value), expected);
    assert.throws(() => withoutNativeAny(() => anySignal(value)), expected);
  }
  assert.strictEqual(listeners(signal), 0);
});

test('Async: anySignal fallback without AbortSignal.any', () => {
  const native = AbortSignal.any;
  withoutNativeAny(() => {
    assert.strictEqual(AbortSignal.any, undefined);
    checkCombinedSignal();
    const { signal } = new AbortController();
    assert.strictEqual(anySignal(), undefined);
    assert.strictEqual(anySignal(null, signal, signal), signal);
  });
  assert.strictEqual(AbortSignal.any, native);
});

test('Async: anySignal fallback removes its listeners', () => {
  withoutNativeAny(() => {
    const winner = new AbortController();
    const loser = new AbortController();
    const idle = new AbortController();
    const signal = anySignal(loser.signal, winner.signal, idle.signal);
    assert.strictEqual(listeners(loser.signal), 1);
    assert.strictEqual(listeners(winner.signal), 1);
    assert.strictEqual(listeners(idle.signal), 1);
    const reason = new Error('Stopped');
    winner.abort(reason);
    assert.strictEqual(signal.reason, reason);
    assert.strictEqual(listeners(loser.signal), 0);
    assert.strictEqual(listeners(winner.signal), 0);
    assert.strictEqual(listeners(idle.signal), 0);
    loser.abort(new Error('Too late'));
    assert.strictEqual(signal.reason, reason);

    const live = new AbortController();
    const dead = AbortSignal.abort(reason);
    const aborted = anySignal(live.signal, dead);
    assert.strictEqual(aborted.reason, reason);
    assert.strictEqual(listeners(live.signal), 0);
  });
});

test('Async: anySignal keeps its sources from being collected', () => {
  const fixture = path.join(__dirname, '../fixtures/any-signal-gc.js');
  const result = spawnSync(process.execPath, ['--expose-gc', fixture], {
    encoding: 'utf8',
  });
  assert.strictEqual(result.stderr, '');
  assert.strictEqual(result.stdout, 'ok\n');
  assert.strictEqual(result.status, 0);
});

test('Async: untilAborted releases the sources of a signal', async () => {
  const first = new AbortController();
  const second = new AbortController();
  const signal = anySignal(first.signal, second.signal);
  assert.strictEqual(await untilAborted('value', signal), 'value');
  assert.strictEqual(listeners(first.signal), 0);
  const pending = untilAborted(new Promise(() => {}), signal);
  second.abort();
  await assert.rejects(pending, (error) => error === second.signal.reason);
  assert.strictEqual(listeners(signal), 0);
  assert.strictEqual(listeners(first.signal), 0);
  assert.strictEqual(listeners(second.signal), 0);
});

test('Async: anySignal works with untilAborted and delay', async () => {
  const first = new AbortController();
  const second = new AbortController();
  const signal = anySignal(first.signal, second.signal);
  const reason = new Error('Stopped');
  const task = untilAborted(new Promise(() => {}), signal);
  const sleeping = delay(1000, signal);
  first.abort(reason);
  await assert.rejects(task, (error) => error === reason);
  await assert.rejects(sleeping, (error) => error === reason);
  assert.strictEqual(await untilAborted('value', anySignal(null)), 'value');
});
