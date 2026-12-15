'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { trackTimers } = require('../fixtures/timers.js');
const { timeout, delay, timeoutify, Pool, Semaphore, collect } = require('..');

const max = 2147483647;

test('Timers: invalid durations never reach the runtime', async (t) => {
  const timers = trackTimers(t);
  const ac = new AbortController();
  for (const ms of [-1, 0.1, NaN, Infinity, max + 1, '10', null]) {
    const options = { concurrency: 1, timeout: ms };
    assert.throws(() => new Semaphore(options), TypeError);
    assert.throws(() => new Pool(options), TypeError);
    assert.throws(() => collect(['key'], options), TypeError);
    await assert.rejects(delay(ms, ac.signal), TypeError);
    await assert.rejects(timeout(ms, ac.signal), TypeError);
    await assert.rejects(timeoutify(Promise.resolve(1), ms), TypeError);
    assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
    assert.equal(timers.size, 0);
  }
});

test('Timers: zero and maximum durations preserve each contract', async (t) => {
  const timers = trackTimers(t);
  for (const ms of [0, max]) {
    const options = { concurrency: 1, size: 1, timeout: ms };
    const semaphore = new Semaphore(options);
    const pool = new Pool(options);
    const collector = collect(['key'], options);
    pool.add(1);
    const held = pool.capture();
    semaphore.take();
    const wait = semaphore.take();
    const pending = pool.capture();
    assert.equal(timers.size, ms ? 3 : 0);
    for (const timer of timers) assert.equal(timer.delay, ms);
    semaphore.leave();
    held.release();
    collector.set('key', 1);
    assert.equal(timers.size, 0);
    await wait;
    semaphore.leave();
    (await pending).release();
    await collector;

    const delayed = delay(ms);
    const deadline = timeout(ms);
    const race = timeoutify(new Promise(() => {}), ms);
    assert.equal(timers.size, 3);
    for (const timer of timers) {
      assert.equal(timer.delay, ms);
      timer.fire();
    }
    await delayed;
    await assert.rejects(deadline, { code: 'ETIMEOUT' });
    await assert.rejects(race, { code: 'ETIMEOUT' });
    assert.equal(timers.size, 0);
  }
});

test('Timers: original reasons and cleanup on early settlement', async (t) => {
  const timers = trackTimers(t);
  const ac = new AbortController();
  const reason = { disconnected: true };
  const delayed = delay(max, ac.signal);
  const deadline = timeout(max, ac.signal);
  const collector = collect(['key'], { timeout: max });
  assert.equal(timers.size, 3);
  ac.abort(reason);
  collector.abort(reason);
  assert.equal(timers.size, 0);
  assert.equal(getEventListeners(ac.signal, 'abort').length, 0);
  assert.equal(collector.signal.reason, reason);
  const same = (error) => error === reason;
  await assert.rejects(collector.then(), same);
  await assert.rejects(delayed, same);
  await assert.rejects(deadline, same);
  await assert.rejects(timeoutify(Promise.reject(reason), max), same);
  assert.equal(timers.size, 0);
  assert.equal(await timeoutify(Promise.resolve(42), 0), 42);
  assert.equal(timers.size, 0);
});
