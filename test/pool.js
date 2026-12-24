'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { trackTimers } = require('../fixtures/timers.js');
const metautil = require('..');

test('Pool: add + next', () => {
  const pool = new metautil.Pool();

  const obj1 = { a: 1 };
  pool.add(obj1);
  const obj2 = { a: 2 };
  pool.add(obj2);
  const obj3 = { a: 3 };
  pool.add(obj3);

  assert.strictEqual(pool.next(), obj1);
  assert.strictEqual(pool.next(), obj2);
  assert.strictEqual(pool.next(), obj3);
  assert.strictEqual(pool.next(), obj1);
});

test('Pool: empty capture', async () => {
  const pool = new metautil.Pool();
  assert.strictEqual(pool.next(), null);
  assert.strictEqual(await pool.capture(), null);
});

test('Pool: capture + release', async () => {
  const pool = new metautil.Pool();

  const obj1 = { a: 1 };
  pool.add(obj1);
  const obj2 = { a: 2 };
  pool.add(obj2);

  assert.strictEqual(pool.isFree(obj1), true);
  assert.strictEqual(pool.isFree(obj2), true);

  const lease = await pool.capture();
  assert(lease instanceof metautil.Lease);
  assert.strictEqual(lease.resource, obj1);
  assert.strictEqual(pool.isFree(obj1), false);
  assert.strictEqual(pool.next(), obj2);

  pool.release(lease);
  assert.strictEqual(pool.isFree(obj1), true);

  const lease2 = await pool.capture();
  assert.strictEqual(lease2.resource, obj1);
  lease2.release();
  assert.strictEqual(pool.isFree(obj1), true);
});

test('Pool: double release error', async () => {
  const pool = new metautil.Pool();
  pool.add({ a: 1 });

  const lease = await pool.capture();
  pool.release(lease);

  assert.throws(() => pool.release(lease), {
    message: 'Pool: release already released',
  });
  assert.throws(() => lease.release(), {
    message: 'Pool: release already released',
  });
});

test('Pool: release unexpected lease error', () => {
  const pool = new metautil.Pool();
  pool.add({ a: 1 });

  assert.throws(() => pool.release({}), {
    message: 'Pool: release unexpected lease',
  });
});

test('Pool: duplicate add error', () => {
  const pool = new metautil.Pool();
  const resource = { a: 1 };

  pool.add(resource);
  assert.throws(() => pool.add(resource), {
    message: 'Pool: add duplicates',
  });
});

test('Pool: waiting capture resolved after release', async () => {
  const pool = new metautil.Pool();

  const obj1 = { a: 1 };
  pool.add(obj1);
  const obj2 = { a: 2 };
  pool.add(obj2);

  const lease1 = await pool.capture();
  const lease2 = await pool.capture();

  const pending = pool.capture();
  pool.release(lease1);

  const lease3 = await pending;
  assert.strictEqual(lease3.resource, obj1);
  assert.strictEqual(pool.isFree(obj1), false);

  pool.release(lease2);
  pool.release(lease3);
});

test('Pool: timeout removes correct waiting item', async (t) => {
  t.mock.timers.enable(['setTimeout']);

  const pool = new metautil.Pool({ timeout: 100 });

  const resource = { a: 1 };
  pool.add(resource);

  const held = await pool.capture();

  const expired = pool.capture().catch((error) => error);
  t.mock.timers.tick(50);
  const pending = pool.capture();

  t.mock.timers.tick(50);

  const error = await expired;
  assert.strictEqual(error.message, 'Pool next item timeout');

  pool.release(held);

  const lease = await pending;
  assert.strictEqual(lease.resource, resource);

  t.mock.timers.reset();
});

test('Pool: add fulfills oldest pending capture', async () => {
  const pool = new metautil.Pool();
  pool.add('A');
  const held = await pool.capture();
  assert.strictEqual(held.resource, 'A');
  const pending = pool.capture();
  pool.add('B');
  const lease = await pending;
  assert.strictEqual(lease.resource, 'B');
  assert.strictEqual(pool.isFree('B'), false);
  held.release();
  lease.release();
});

test('Pool: waiting capture before new resource preserves FIFO', async () => {
  const pool = new metautil.Pool();
  pool.add('A');
  const held = await pool.capture();
  const first = pool.capture();
  const second = pool.capture();
  pool.add('B');
  pool.add('C');
  const leaseB = await first;
  const leaseC = await second;
  assert.strictEqual(leaseB.resource, 'B');
  assert.strictEqual(leaseC.resource, 'C');
  held.release();
  leaseB.release();
  leaseC.release();
});

test('Pool: pending waiter timeout removes only that waiter', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const pool = new metautil.Pool({ timeout: 100 });
  pool.add('A');
  const held = await pool.capture();
  const expired = pool.capture().catch((error) => error);
  t.mock.timers.tick(50);
  const pending = pool.capture();
  t.mock.timers.tick(50);
  const error = await expired;
  assert.strictEqual(error.message, 'Pool next item timeout');
  pool.add('B');
  const lease = await pending;
  assert.strictEqual(lease.resource, 'B');
  held.release();
  lease.release();
  t.mock.timers.reset();
});

test('Pool: many concurrent captures never duplicate same lease', async () => {
  const pool = new metautil.Pool();
  const resources = [];
  for (let i = 0; i < 8; i++) {
    const resource = { id: i };
    resources.push(resource);
    pool.add(resource);
  }
  const active = new Set();
  const tasks = [];
  for (let i = 0; i < 1000; i++) {
    tasks.push(
      (async () => {
        const lease = await pool.capture();
        assert.strictEqual(active.has(lease.resource), false);
        active.add(lease.resource);
        await Promise.resolve();
        active.delete(lease.resource);
        lease.release();
      })(),
    );
  }
  await Promise.all(tasks);
  for (let i = 0; i < resources.length; i++) {
    assert.strictEqual(pool.isFree(resources[i]), true);
  }
});

test('Pool: double release throws', async () => {
  const pool = new metautil.Pool();
  pool.add({ id: 1 });
  const lease = await pool.capture();
  pool.release(lease);
  assert.throws(() => pool.release(lease), {
    message: 'Pool: release already released',
  });
  assert.throws(() => lease.release(), {
    message: 'Pool: release already released',
  });
});

test('Pool: false/zero/empty-string resources are capturable', async () => {
  const resources = [false, 0, ''];
  for (let i = 0; i < resources.length; i++) {
    const resource = resources[i];
    const pool = new metautil.Pool();
    pool.add(resource);
    const lease = await pool.capture();
    assert.strictEqual(lease.resource, resource);
    assert.strictEqual(pool.isFree(resource), false);
    lease.release();
    assert.strictEqual(pool.isFree(resource), true);
  }
});

test('Pool: unexpected lease rejected', async () => {
  const pool = new metautil.Pool();
  pool.add({ id: 1 });
  const other = new metautil.Pool();
  other.add({ id: 2 });
  const foreign = await other.capture();
  assert.throws(() => pool.release({}), {
    message: 'Pool: release unexpected lease',
  });
  assert.throws(() => pool.release(foreign), {
    message: 'Pool: release unexpected lease',
  });
  foreign.release();
});

test('Pool: round robin remains stable', () => {
  const pool = new metautil.Pool();
  pool.add('A');
  pool.add('B');
  pool.add('C');
  assert.strictEqual(pool.next(), 'A');
  assert.strictEqual(pool.next(), 'B');
  assert.strictEqual(pool.next(), 'C');
  assert.strictEqual(pool.next(), 'A');
  assert.strictEqual(pool.isFree('A'), true);
  assert.strictEqual(pool.isFree('B'), true);
  assert.strictEqual(pool.isFree('C'), true);
});

test('Pool: zero available causes no false free state', async () => {
  const pool = new metautil.Pool();
  const resources = ['A', 'B'];
  pool.add(resources[0]);
  pool.add(resources[1]);
  const first = await pool.capture();
  const second = await pool.capture();
  assert.strictEqual(pool.isFree(resources[0]), false);
  assert.strictEqual(pool.isFree(resources[1]), false);
  first.release();
  second.release();
  assert.strictEqual(pool.isFree(resources[0]), true);
  assert.strictEqual(pool.isFree(resources[1]), true);
});

test('Pool: run releases its lease on return, throw or rejection', async () => {
  const pool = new metautil.Pool();
  await assert.rejects(
    pool.run(() => 1),
    /empty/,
  );
  pool.add(7);
  assert.strictEqual(await pool.run((n) => n + 1), 8);
  const reason = new Error('failed');
  await assert.rejects(
    pool.run(() => {
      throw reason;
    }),
    (error) => error === reason,
  );
  const job = pool.run(async (n) => {
    assert.strictEqual(pool.isFree(n), false);
    await Promise.resolve();
    throw reason;
  });
  const next = pool.run((n) => n);
  assert.strictEqual(pool.pending, 1);
  await assert.rejects(job, (error) => error === reason);
  assert.strictEqual(await next, 7);
  assert.strictEqual(pool.pending, 0);
  assert.strictEqual(pool.isFree(7), true);
});

test('Pool: cancelled waiters never capture resources', async () => {
  const pool = new metautil.Pool({ timeout: 1000 });
  const controller = new AbortController();
  pool.add('a');
  const held = await pool.capture();
  const cancelled = pool.capture(controller.signal);
  const next = pool.capture();
  controller.abort();
  await assert.rejects(cancelled, (err) => err === controller.signal.reason);
  assert.strictEqual(pool.pending, 1);
  held.release();
  const lease = await next;
  assert.strictEqual(lease.resource, 'a');
  lease.release();
  await assert.rejects(pool.capture(controller.signal), { name: 'AbortError' });
  assert.strictEqual(pool.isFree('a'), true);
});

test('Pool: resource identity includes NaN and timeout is validated', () => {
  const pool = new metautil.Pool();
  pool.add(NaN);
  assert.strictEqual(pool.isFree(NaN), true);
  assert.throws(() => pool.add(NaN), /duplicates/);
  for (const timeout of [-1, Infinity, NaN]) {
    assert.throws(() => new metautil.Pool({ timeout }), /timeout/);
  }
});

test('Pool: cap waiting captures and reuse freed queue capacity', async () => {
  for (const maxPending of [-1, 0.5, NaN, Infinity]) {
    assert.throws(() => new metautil.Pool({ maxPending }), /maxPending/);
  }
  const pool = new metautil.Pool({ maxPending: 1 });
  pool.add(1);
  const held = pool.capture();
  const first = pool.capture();
  await assert.rejects(pool.capture(), /queue is full/);
  assert.strictEqual(pool.pending, 1);
  pool.cancelPending();
  await assert.rejects(first, { name: 'AbortError' });
  assert.strictEqual(pool.pending, 0);
  const next = pool.capture();
  held.release();
  assert.strictEqual(pool.pending, 0);
  assert.strictEqual(pool.next(), null);
  (await next).release();
  assert.strictEqual(pool.next(), 1);

  const immediate = new metautil.Pool({ maxPending: 0 });
  immediate.add(1);
  const lease = immediate.capture();
  await assert.rejects(immediate.capture(), /queue is full/);
  assert.strictEqual(immediate.pending, 0);
  lease.release();
});

test('Pool: removing resources preserves round robin and capacity', () => {
  const pool = new metautil.Pool();
  for (const n of [1, 2, 3, 4]) pool.add(n);
  assert.strictEqual(pool.next(), 1);
  assert.strictEqual(pool.remove(1), true);
  assert.strictEqual(pool.remove(1), false);
  assert.strictEqual(pool.next(), 2);
  assert.strictEqual(pool.remove(3), true);
  assert.strictEqual(pool.next(), 4);
  assert.strictEqual(pool.next(), 2);
  assert.strictEqual(pool.remove(4), true);
  assert.strictEqual(pool.next(), 2);
  assert.strictEqual(pool.remove(2), true);
  assert.strictEqual(pool.next(), null);
  assert.strictEqual(pool.capture(), null);
  pool.add(5);
  assert.strictEqual(pool.next(), 5);
});

test('Pool: stale leases cannot release a replacement', async () => {
  for (const sameIdentity of [false, true]) {
    const pool = new metautil.Pool();
    const initial = {};
    const replacement = sameIdentity ? initial : {};
    pool.add(initial);
    const old = pool.capture();
    const first = pool.capture();
    const second = pool.capture();
    assert.strictEqual(pool.pending, 2);
    assert.strictEqual(pool.remove(initial), true);
    assert.strictEqual(pool.isFree(initial), false);
    assert.strictEqual(pool.pending, 2);
    assert.strictEqual(pool.next(), null);
    pool.add(replacement);
    assert.strictEqual(pool.pending, 1);
    const current = await first;
    assert.strictEqual(current.resource, replacement);
    pool.release(old);
    assert.throws(() => old.release(), /already released/);
    assert.strictEqual(pool.pending, 1);
    assert.strictEqual(pool.isFree(replacement), false);
    current.release();
    assert.strictEqual(pool.pending, 0);
    const last = await second;
    assert.strictEqual(last.resource, replacement);
    last.release();
    assert.strictEqual(pool.isFree(replacement), true);
  }
});

test('Pool: select immediately or wait for a ready resource', async (t) => {
  const timers = trackTimers(t);
  const pool = new metautil.Pool({ timeout: 100 });
  const invoke = (worker) => worker;
  const dispatch = () => {
    const worker = pool.next();
    return worker === null ? pool.run(invoke) : invoke(worker);
  };
  pool.add('A');
  assert.strictEqual(dispatch(), 'A');
  assert.strictEqual(pool.isFree('A'), true);
  const held = pool.capture();
  const first = dispatch();
  assert.strictEqual(pool.pending, 1);
  const [timer] = timers;
  assert.strictEqual(timer.delay, 100);
  timer.fire();
  await assert.rejects(first, /timeout/);
  assert.strictEqual(pool.pending, 0);
  const next = dispatch();
  assert.strictEqual(pool.pending, 1);
  pool.add('B');
  assert.strictEqual(pool.isFree('B'), false);
  assert.strictEqual(pool.pending, 0);
  assert.strictEqual(await next, 'B');
  assert.strictEqual(pool.isFree('B'), true);
  assert.strictEqual(timers.size, 0);
  held.release();
});

test('Pool: run skips the task aborted at the hand-off', async () => {
  const pool = new metautil.Pool();
  const controller = new AbortController();
  const reason = new Error('stop');
  let calls = 0;
  pool.add('A');
  const lease = pool.capture();
  const running = pool.run(() => void calls++, controller.signal);
  lease.release();
  controller.abort(reason);
  await assert.rejects(running, (error) => error === reason);
  assert.equal(calls, 0);
  assert.equal(pool.isFree('A'), true);
});

test('Pool: run with a free resource always starts the task', async () => {
  const pool = new metautil.Pool();
  const controller = new AbortController();
  pool.add('A');
  const running = pool.run((name) => name, controller.signal);
  controller.abort();
  assert.equal(await running, 'A');
  assert.equal(pool.isFree('A'), true);
});
