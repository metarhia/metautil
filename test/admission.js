'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { Pool, Semaphore, timeoutify } = require('..');
const { trackTimers } = require('../fixtures/timers.js');

test('Semaphore: take is synchronous unless queued', async (t) => {
  const timers = trackTimers(t);
  const semaphore = new Semaphore({ concurrency: 1, size: 1, timeout: 50 });
  const ac = new AbortController();
  const reason = { stopped: true };
  const aborted = AbortSignal.abort(reason);
  assert.throws(
    () => semaphore.take(aborted),
    (error) => error === reason,
  );
  await assert.rejects(semaphore.enter(aborted), (error) => error === reason);
  assert.equal(semaphore.counter, 1);
  assert.equal(semaphore.take(ac.signal), null);
  assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
  assert.equal(timers.size, 0);
  ac.abort();
  assert.equal(semaphore.counter, 0);
  const first = semaphore.take();
  assert.ok(first instanceof Promise);
  assert.throws(() => semaphore.take(), /queue is full/);
  await assert.rejects(semaphore.enter(), /queue is full/);
  assert.equal(semaphore.pending, 1);
  assert.equal(timers.size, 1);
  semaphore.leave();
  assert.equal(timers.size, 0);
  assert.equal(semaphore.counter, 0);
  const next = semaphore.enter();
  assert.equal(semaphore.pending, 1);
  await first;
  semaphore.leave();
  await next;
  semaphore.leave();
  assert.throws(() => semaphore.leave(), /over-release/);
  assert.equal(semaphore.counter, 1);
  assert.equal(semaphore.pending, 0);
  assert.equal(timers.size, 0);
});

test('Semaphore: response deadline keeps the slot', async (t) => {
  const timers = trackTimers(t);
  const semaphore = new Semaphore({ concurrency: 1, size: 1 });
  const ac = new AbortController();
  let finish;
  const work = new Promise((resolve) => {
    finish = resolve;
  });
  const running = semaphore.run(() => work, ac.signal);
  const response = timeoutify(running, 10);
  const next = semaphore.take();
  const [timer] = timers;
  timer.fire();
  await assert.rejects(response, { code: 'ETIMEOUT' });
  ac.abort();
  assert.equal(semaphore.counter, 0);
  assert.equal(semaphore.pending, 1);
  finish();
  await running;
  await next;
  assert.equal(semaphore.pending, 0);
  assert.equal(semaphore.counter, 0);
  semaphore.leave();
  assert.equal(semaphore.empty, true);
});

const semaphoreQueue = () => {
  const gate = new Semaphore({ concurrency: 1, size: 128, timeout: 100 });
  return {
    gate,
    take: (signal) => gate.take(signal),
    release: () => gate.leave(),
    check(free, pending) {
      assert.equal(gate.counter, Number(free));
      assert.equal(gate.empty, free);
      assert.equal(gate.pending, pending);
    },
  };
};

const poolQueue = () => {
  const gate = new Pool({ timeout: 100 });
  gate.add('worker');
  return {
    gate,
    take: (signal) => gate.capture(signal),
    release: (lease) => lease.release(),
    check(free, pending) {
      assert.equal(gate.isFree('worker'), free);
      assert.equal(gate.next(), free ? 'worker' : null);
      assert.equal(gate.pending, pending);
    },
  };
};

for (const [name, create] of [
  ['Semaphore', semaphoreQueue],
  ['Pool', poolQueue],
]) {
  test(`${name}: shared signal removes head, middle and tail`, async (t) => {
    const timers = trackTimers(t);
    const { take, release, check } = create();
    const ac = new AbortController();
    check(true, 0);
    const held = take();
    check(false, 0);
    const first = take(ac.signal);
    check(false, 1);
    const a = take();
    check(false, 2);
    const middle = take(ac.signal);
    check(false, 3);
    const b = take();
    check(false, 4);
    const last = take(ac.signal);
    check(false, 5);
    assert.equal(timers.size, 5);
    ac.abort(null);
    check(false, 2);
    assert.equal(timers.size, 2);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
    for (const wait of [first, middle, last]) {
      await assert.rejects(wait, (error) => error === null);
    }
    const c = take();
    check(false, 3);
    release(held);
    check(false, 2);
    release(await a);
    check(false, 1);
    release(await b);
    check(false, 0);
    release(await c);
    check(true, 0);
    assert.equal(timers.size, 0);
  });

  test(`${name}: shutdown clears waits and allows reuse`, async (t) => {
    const timers = trackTimers(t);
    const { gate, take, release, check } = create();
    const ac = new AbortController();
    const held = take();
    const reason = { shutdown: true };
    const pending = [];
    for (let i = 0; i < 128; i++) {
      pending.push(take(ac.signal));
      check(false, i + 1);
    }
    assert.equal(timers.size, 128);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 1);
    const [stale] = timers;
    gate.cancelPending(reason);
    check(false, 0);
    gate.cancelPending();
    assert.equal(timers.size, 0);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
    const retry = take(ac.signal);
    stale.fire();
    check(false, 1);
    release(held);
    check(false, 0);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
    ac.abort();
    release(await retry);
    check(true, 0);
    assert.equal(timers.size, 0);
    for (const wait of pending) {
      await assert.rejects(wait, (error) => error === reason);
    }
  });

  test(`${name}: timeout, abort and release settle only once`, async (t) => {
    const timers = trackTimers(t);
    const { gate, take, release, check } = create();
    const held = take();
    const expired = new AbortController();
    const ac = new AbortController();
    ac.signal.addEventListener('abort', () => release(held), { once: true });
    const first = take(expired.signal);
    const second = take(ac.signal);
    const third = take();
    check(false, 3);
    const [timer, stale] = timers;
    timer.fire();
    check(false, 2);
    assert.equal(getEventListeners(expired.signal, 'abort').length, 0);
    expired.abort();
    ac.abort();
    check(false, 0);
    stale.fire();
    gate.cancelPending();
    check(false, 0);
    await assert.rejects(first, /timeout/);
    await assert.rejects(second, (error) => error === ac.signal.reason);
    release(await third);
    check(true, 0);
    assert.equal(timers.size, 0);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
  });
}
