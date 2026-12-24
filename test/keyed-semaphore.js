'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { KeyedSemaphore, Semaphore } = require('..');

const UNLIMITED = Number.MAX_SAFE_INTEGER;

const deferred = () => {
  let resolve = null;
  let reject = null;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

test('KeyedSemaphore: take is synchronous unless queued', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 1 });
  assert.equal(keyed.count, 0);
  assert.equal(keyed.take('a'), null);
  const waiting = keyed.take('a');
  assert.ok(waiting instanceof Promise);
  assert.throws(() => keyed.take('a'), { message: 'Semaphore queue is full' });
  assert.equal(keyed.count, 1);
  keyed.leave('a');
  assert.equal(await waiting, undefined);
  assert.equal(keyed.count, 1);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: enter always returns a promise', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1 });
  const entered = keyed.enter('a');
  assert.ok(entered instanceof Promise);
  assert.equal(await entered, undefined);
  const refused = keyed.enter('a');
  assert.ok(refused instanceof Promise);
  await assert.rejects(refused, { message: 'Semaphore queue is full' });
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: independent keys do not block each other', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 1 });
  assert.equal(keyed.take('a'), null);
  assert.equal(keyed.take('b'), null);
  assert.equal(keyed.take('c'), null);
  assert.equal(keyed.count, 3);
  const gate = deferred();
  let finished = false;
  const blocked = keyed.run('a', () => {
    finished = true;
  });
  const free = keyed.run('d', () => gate.promise);
  assert.equal(keyed.count, 4);
  assert.equal(await keyed.run('e', () => 'done'), 'done');
  assert.equal(finished, false);
  keyed.leave('a');
  await blocked;
  assert.equal(finished, true);
  gate.resolve();
  await free;
  keyed.leave('b');
  keyed.leave('c');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: one key runs tasks in order', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: UNLIMITED });
  const order = [];
  const failure = new Error('failed');
  const task = (name, error) => async () => {
    order.push(`${name}:start`);
    await Promise.resolve();
    order.push(`${name}:end`);
    if (error) throw error;
    return name;
  };
  const first = keyed.run('chat', task('first'));
  const second = keyed.run('chat', task('second', failure));
  const other = keyed.run('other', task('other'));
  const third = keyed.run('chat', task('third'));
  const fourth = keyed.run('chat', () => {
    order.push('fourth');
    throw failure;
  });
  const fifth = keyed.run('chat', task('fifth'));
  assert.equal(keyed.count, 2);
  assert.equal(keyed.get('chat').pending, 4);
  assert.equal(await first, 'first');
  await assert.rejects(second, (error) => error === failure);
  assert.equal(await third, 'third');
  await assert.rejects(fourth, (error) => error === failure);
  assert.equal(await fifth, 'fifth');
  assert.equal(await other, 'other');
  const chat = order.filter((step) => !step.startsWith('other'));
  assert.deepEqual(chat, [
    'first:start',
    'first:end',
    'second:start',
    'second:end',
    'third:start',
    'third:end',
    'fourth',
    'fifth:start',
    'fifth:end',
  ]);
  assert.deepEqual(order.slice(0, 2), ['first:start', 'other:start']);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: run starts at once when a slot is free', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 2 });
  let started = 0;
  const gate = deferred();
  const work = () => {
    started++;
    return gate.promise;
  };
  const first = keyed.run('a', work);
  assert.equal(started, 1);
  const second = keyed.run('a', work);
  assert.equal(started, 2);
  assert.equal(keyed.get('a').counter, 0);
  gate.resolve('value');
  assert.deepEqual(await Promise.all([first, second]), ['value', 'value']);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: size zero refuses at the cap per key', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 2 });
  const gate = deferred();
  const hold = () => gate.promise;
  const held = [keyed.run('grant', hold), keyed.run('grant', hold)];
  let called = false;
  const refused = keyed.run('grant', () => {
    called = true;
  });
  await assert.rejects(refused, { message: 'Semaphore queue is full' });
  assert.equal(called, false);
  assert.equal(await keyed.run('another', () => 1), 1);
  assert.equal(keyed.count, 1);
  assert.equal(keyed.get('grant').counter, 0);
  gate.resolve();
  await Promise.all(held);
  assert.equal(keyed.get('grant'), undefined);
  assert.equal(keyed.count, 0);
  assert.equal(await keyed.run('grant', () => 2), 2);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: manual counting frees the key at zero', () => {
  const keyed = new KeyedSemaphore({ concurrency: 3 });
  keyed.take('client');
  keyed.take('client');
  keyed.take('client');
  assert.throws(() => keyed.take('client'), /Semaphore queue is full/);
  assert.equal(keyed.get('client').counter, 0);
  keyed.leave('client');
  assert.equal(keyed.get('client').counter, 1);
  assert.equal(keyed.take('client'), null);
  keyed.leave('client');
  keyed.leave('client');
  assert.equal(keyed.count, 1);
  keyed.leave('client');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: get inspects a tracked key', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 2, size: 5, timeout: 50 });
  assert.equal(keyed.get('a'), undefined);
  keyed.take('a');
  const semaphore = keyed.get('a');
  assert.ok(semaphore instanceof Semaphore);
  assert.equal(semaphore.concurrency, 2);
  assert.equal(semaphore.size, 5);
  assert.equal(semaphore.timeout, 50);
  assert.equal(semaphore.counter, 1);
  assert.equal(semaphore.pending, 0);
  assert.equal(semaphore.empty, false);
  keyed.take('a');
  const waiting = keyed.take('a');
  assert.equal(semaphore.counter, 0);
  assert.equal(semaphore.pending, 1);
  keyed.leave('a');
  await waiting;
  assert.equal(keyed.get('a'), semaphore);
  keyed.leave('a');
  keyed.leave('a');
  assert.equal(keyed.get('a'), undefined);
  keyed.take('a');
  assert.notEqual(keyed.get('a'), semaphore);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: abort while waiting keeps the holder', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 2 });
  const controller = new AbortController();
  const reason = new Error('stop');
  keyed.take('a');
  const waiting = keyed.enter('a', controller.signal);
  const running = keyed.run('a', () => 'next', controller.signal);
  assert.equal(keyed.get('a').pending, 2);
  controller.abort(reason);
  await assert.rejects(waiting, (error) => error === reason);
  await assert.rejects(running, (error) => error === reason);
  assert.equal(keyed.count, 1);
  assert.equal(keyed.get('a').pending, 0);
  assert.equal(keyed.get('a').counter, 0);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: timeout while waiting keeps the holder', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 2, timeout: 100 });
  keyed.take('a');
  const first = keyed.take('a');
  t.mock.timers.tick(50);
  const second = keyed.take('a');
  t.mock.timers.tick(50);
  await assert.rejects(first, { message: 'Semaphore timeout' });
  assert.equal(keyed.count, 1);
  assert.equal(keyed.get('a').pending, 1);
  keyed.leave('a');
  await second;
  assert.equal(keyed.count, 1);
  t.mock.timers.tick(1000);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
  t.mock.timers.reset();
});

test('KeyedSemaphore: aborted signal leaves no entry', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 1 });
  const reason = new Error('aborted');
  const signal = AbortSignal.abort(reason);
  assert.throws(
    () => keyed.take('new', signal),
    (error) => error === reason,
  );
  assert.equal(keyed.count, 0);
  await assert.rejects(keyed.enter('new', signal), (error) => error === reason);
  let called = false;
  const running = keyed.run(
    'new',
    () => {
      called = true;
    },
    signal,
  );
  await assert.rejects(running, (error) => error === reason);
  assert.equal(called, false);
  assert.equal(keyed.count, 0);
  keyed.take('held');
  assert.throws(
    () => keyed.take('held', signal),
    (error) => error === reason,
  );
  assert.equal(keyed.get('held').pending, 0);
  keyed.leave('held');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: run releases the key when the task fails', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1 });
  const sync = keyed.run('a', () => {
    throw new Error('sync');
  });
  assert.equal(keyed.count, 0);
  await assert.rejects(sync, /sync/);
  const rejected = keyed.run('a', async () => {
    await Promise.resolve();
    throw new Error('async');
  });
  await assert.rejects(rejected, /async/);
  assert.equal(keyed.count, 0);
  assert.equal(await keyed.run('a', () => 'value'), 'value');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: run skips the task aborted at the hand-off', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 1 });
  const controller = new AbortController();
  const reason = new Error('stop');
  let calls = 0;
  keyed.take('a');
  const running = keyed.run('a', () => void calls++, controller.signal);
  keyed.leave('a');
  controller.abort(reason);
  await assert.rejects(running, (error) => error === reason);
  assert.equal(calls, 0);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: cancelPending rejects waiters of all keys', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 2 });
  keyed.take('a');
  keyed.take('b');
  keyed.take('idle');
  const waiters = [keyed.take('a'), keyed.take('a'), keyed.take('b')];
  const reason = new Error('shutdown');
  keyed.cancelPending(reason);
  for (let i = 0; i < waiters.length; i++) {
    await assert.rejects(waiters[i], (error) => error === reason);
  }
  assert.equal(keyed.count, 3);
  assert.equal(keyed.get('a').pending, 0);
  assert.equal(keyed.get('a').counter, 0);
  const late = keyed.take('b');
  keyed.cancelPending();
  await assert.rejects(late, { name: 'AbortError', message: 'Wait cancelled' });
  keyed.leave('a');
  keyed.leave('b');
  keyed.leave('idle');
  assert.equal(keyed.count, 0);
  keyed.cancelPending();
  assert.equal(keyed.take('a'), null);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: over-release throws for an idle key', () => {
  const keyed = new KeyedSemaphore({ concurrency: 2 });
  assert.throws(() => keyed.leave('unknown'), {
    name: 'Error',
    message: 'Semaphore over-release',
  });
  assert.equal(keyed.count, 0);
  keyed.take('a');
  keyed.leave('a');
  assert.throws(() => keyed.leave('a'), /Semaphore over-release/);
  keyed.take('a');
  assert.throws(() => keyed.leave('b'), /Semaphore over-release/);
  assert.equal(keyed.get('a').counter, 1);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: invalid options throw in the constructor', () => {
  const invalid = [
    { concurrency: 0 },
    { concurrency: -1 },
    { concurrency: 1.5 },
    { concurrency: Number.NaN },
    { concurrency: Infinity },
    { concurrency: '1' },
    {},
    { concurrency: 1, size: -1 },
    { concurrency: 1, size: 1.5 },
    { concurrency: 1, size: Infinity },
    { concurrency: 1, timeout: -1 },
    { concurrency: 1, timeout: Number.NaN },
    { concurrency: 1, timeout: Infinity },
    { concurrency: 1, timeout: 2 ** 31 },
  ];
  for (let i = 0; i < invalid.length; i++) {
    const options = invalid[i];
    assert.throws(() => new KeyedSemaphore(options), TypeError);
    assert.throws(() => new Semaphore(options), TypeError);
  }
  assert.throws(() => new KeyedSemaphore(null), TypeError);
});

test('KeyedSemaphore: options are read once', () => {
  const options = { concurrency: 1, size: 0, timeout: 0 };
  const keyed = new KeyedSemaphore(options);
  options.concurrency = 5;
  options.size = 5;
  keyed.take('a');
  assert.equal(keyed.get('a').concurrency, 1);
  assert.throws(() => keyed.take('a'), /Semaphore queue is full/);
  keyed.leave('a');
});

test('KeyedSemaphore: keys compare like Map keys', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 1 });
  const object = {};
  const other = {};
  const keys = [0, '', '0', false, null, undefined, Number.NaN, object];
  for (let i = 0; i < keys.length; i++) {
    assert.equal(keyed.take(keys[i]), null);
  }
  assert.equal(keyed.count, keys.length);
  assert.throws(() => keyed.take(-0), /Semaphore queue is full/);
  assert.throws(() => keyed.take(Number.NaN), /Semaphore queue is full/);
  assert.throws(() => keyed.take(object), /Semaphore queue is full/);
  assert.equal(keyed.take(other), null);
  assert.equal(keyed.count, keys.length + 1);
  assert.equal(keyed.get(0).counter, 0);
  assert.equal(keyed.get('').counter, 0);
  for (let i = 0; i < keys.length; i++) keyed.leave(keys[i]);
  assert.equal(keyed.count, 1);
  assert.throws(() => keyed.leave({}), /Semaphore over-release/);
  assert.equal(await keyed.run(0, () => 'zero'), 'zero');
  assert.equal(await keyed.run('', () => 'empty'), 'empty');
  keyed.leave(other);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: contention over many keys leaves nothing', async () => {
  const keyed = new KeyedSemaphore({ concurrency: 2, size: UNLIMITED });
  const active = new Map();
  let peak = 0;
  const job = (key, i) => async () => {
    const running = (active.get(key) ?? 0) + 1;
    active.set(key, running);
    if (running > peak) peak = running;
    await Promise.resolve();
    active.set(key, active.get(key) - 1);
    if (i % 7 === 0) throw new Error('failed');
    return i;
  };
  const tasks = [];
  for (let i = 0; i < 1000; i++) {
    const key = i % 25;
    tasks.push(keyed.run(key, job(key, i)).catch(() => -1));
  }
  assert.equal(keyed.count, 25);
  const results = await Promise.all(tasks);
  assert.equal(results.length, 1000);
  assert.equal(results[1], 1);
  assert.equal(results[7], -1);
  assert.equal(peak, 2);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: options per key in one instance', async () => {
  const keyed = new KeyedSemaphore();
  assert.equal(keyed.count, 0);
  const wide = { concurrency: 2, size: 1 };
  const narrow = { concurrency: 1 };
  assert.equal(keyed.take('wide', undefined, wide), null);
  assert.equal(keyed.take('wide', undefined, wide), null);
  assert.equal(keyed.take('narrow', undefined, narrow), null);
  assert.equal(keyed.get('wide').concurrency, 2);
  assert.equal(keyed.get('wide').size, 1);
  assert.equal(keyed.get('narrow').concurrency, 1);
  assert.equal(keyed.get('narrow').size, 0);
  const waiting = keyed.take('wide', undefined, wide);
  assert.ok(waiting instanceof Promise);
  assert.throws(() => keyed.take('wide', undefined, wide), {
    message: 'Semaphore queue is full',
  });
  assert.throws(() => keyed.take('narrow', undefined, narrow), {
    message: 'Semaphore queue is full',
  });
  keyed.leave('wide');
  await waiting;
  keyed.leave('wide');
  keyed.leave('wide');
  keyed.leave('narrow');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: options of a key replace the defaults', () => {
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 5, timeout: 100 });
  keyed.take('own', undefined, { concurrency: 2 });
  const own = keyed.get('own');
  assert.equal(own.concurrency, 2);
  assert.equal(own.size, 0);
  assert.equal(own.timeout, 0);
  keyed.take('default');
  const byDefault = keyed.get('default');
  assert.equal(byDefault.concurrency, 1);
  assert.equal(byDefault.size, 5);
  assert.equal(byDefault.timeout, 100);
  keyed.take('null', undefined, null);
  assert.equal(keyed.get('null').size, 5);
  keyed.leave('own');
  keyed.leave('default');
  keyed.leave('null');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: a tracked key keeps its options', () => {
  const keyed = new KeyedSemaphore();
  keyed.take('unit', undefined, { concurrency: 1 });
  const semaphore = keyed.get('unit');
  // A reloaded configuration does not split the limit of a busy name
  assert.throws(() => keyed.take('unit', undefined, { concurrency: 5 }), {
    message: 'Semaphore queue is full',
  });
  assert.equal(keyed.get('unit'), semaphore);
  // Ignored together with the rest, so not validated either
  assert.throws(() => keyed.take('unit', undefined, { concurrency: 0 }), {
    message: 'Semaphore queue is full',
  });
  assert.throws(() => keyed.take('unit'), {
    message: 'Semaphore queue is full',
  });
  keyed.leave('unit');
  assert.equal(keyed.count, 0);
  keyed.take('unit', undefined, { concurrency: 5 });
  assert.equal(keyed.get('unit').concurrency, 5);
  assert.equal(keyed.take('unit'), null);
  assert.equal(keyed.get('unit').counter, 3);
  keyed.leave('unit');
  keyed.leave('unit');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: options of a key are read once', () => {
  const keyed = new KeyedSemaphore();
  const options = { concurrency: 1 };
  keyed.take('a', undefined, options);
  options.concurrency = 5;
  options.size = 5;
  assert.equal(keyed.get('a').concurrency, 1);
  assert.throws(() => keyed.take('a', undefined, options), {
    message: 'Semaphore queue is full',
  });
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: a new key needs options', async () => {
  const keyed = new KeyedSemaphore();
  const required = { name: 'TypeError', message: /options are required/ };
  assert.throws(() => keyed.take('a'), required);
  assert.throws(() => keyed.take('a', undefined, null), required);
  await assert.rejects(keyed.enter('a'), required);
  let called = false;
  const running = keyed.run('a', () => {
    called = true;
  });
  await assert.rejects(running, required);
  assert.equal(called, false);
  assert.equal(keyed.count, 0);
  assert.equal(keyed.get('a'), undefined);
  assert.throws(() => keyed.leave('a'), /Semaphore over-release/);
});

test('KeyedSemaphore: invalid options of a key leave no entry', async () => {
  const invalid = [
    { concurrency: 0 },
    { concurrency: '1' },
    {},
    { concurrency: 1, size: -1 },
    { concurrency: 1, timeout: Number.NaN },
    1,
    'options',
  ];
  const keyed = new KeyedSemaphore({ concurrency: 1 });
  for (let i = 0; i < invalid.length; i++) {
    const options = invalid[i];
    assert.throws(() => keyed.take('a', undefined, options), TypeError);
    await assert.rejects(keyed.enter('a', undefined, options), TypeError);
    const running = keyed.run('a', () => 'done', undefined, options);
    await assert.rejects(running, TypeError);
    assert.equal(keyed.count, 0);
  }
  assert.equal(keyed.take('a'), null);
  keyed.leave('a');
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: an aborted signal precedes options', () => {
  const keyed = new KeyedSemaphore();
  const reason = new Error('aborted');
  const signal = AbortSignal.abort(reason);
  assert.throws(
    () => keyed.take('a', signal),
    (error) => error === reason,
  );
  assert.throws(
    () => keyed.take('a', signal, { concurrency: 0 }),
    (error) => error === reason,
  );
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: enter and run pass options of a key', async () => {
  const keyed = new KeyedSemaphore();
  const options = { concurrency: 2, size: 1 };
  const controller = new AbortController();
  const { signal } = controller;
  await keyed.enter('a', signal, options);
  assert.equal(keyed.get('a').concurrency, 2);
  const gate = deferred();
  let active = 0;
  let peak = 0;
  const task = async () => {
    active++;
    peak = Math.max(peak, active);
    await gate.promise;
    active--;
    return 'done';
  };
  const running = keyed.run('a', task, signal, options);
  const queued = keyed.run('a', task, signal, options);
  assert.equal(keyed.get('a').pending, 1);
  await assert.rejects(keyed.run('a', task, signal, options), {
    message: 'Semaphore queue is full',
  });
  keyed.leave('a');
  gate.resolve();
  assert.deepEqual(await Promise.all([running, queued]), ['done', 'done']);
  assert.equal(peak, 2);
  assert.equal(keyed.count, 0);
  assert.equal(await keyed.run('b', () => 1, undefined, options), 1);
  assert.equal(keyed.count, 0);
});

test('KeyedSemaphore: timeout from options of a key', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const keyed = new KeyedSemaphore({ concurrency: 1, size: 1, timeout: 1000 });
  keyed.take('fast', undefined, { concurrency: 1, size: 1, timeout: 100 });
  keyed.take('slow');
  const fast = keyed.take('fast');
  const slow = keyed.take('slow');
  let slowExpired = false;
  slow.catch(() => {
    slowExpired = true;
  });
  t.mock.timers.tick(100);
  await assert.rejects(fast, { message: 'Semaphore timeout' });
  assert.equal(slowExpired, false);
  assert.equal(keyed.get('slow').pending, 1);
  keyed.leave('slow');
  await slow;
  keyed.leave('slow');
  keyed.leave('fast');
  assert.equal(keyed.count, 0);
  t.mock.timers.reset();
});

// The bundle reads the global crypto object, absent in Node.js 18
const noBundle = parseInt(process.versions.node, 10) < 19;

test('KeyedSemaphore: browser bundle', { skip: noBundle }, async () => {
  const browser = await import('../metautil.mjs');
  const keyed = new browser.KeyedSemaphore({ concurrency: 1, size: 1 });
  const order = [];
  const first = keyed.run('a', async () => void order.push('first'));
  const second = keyed.run('a', () => void order.push('second'));
  assert.ok(keyed.get('a') instanceof browser.Semaphore);
  assert.throws(() => keyed.take('a'), /Semaphore queue is full/);
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first', 'second']);
  assert.equal(keyed.count, 0);
  const perKey = new browser.KeyedSemaphore();
  assert.throws(() => perKey.take('a'), TypeError);
  assert.equal(perKey.take('a', undefined, { concurrency: 2 }), null);
  assert.equal(perKey.get('a').concurrency, 2);
  perKey.leave('a');
  assert.equal(perKey.count, 0);
});
