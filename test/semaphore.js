'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { Semaphore, delay } = require('..');

const concurrency = 3;

test('Semaphore: enter and leave track counter and empty', async () => {
  const semaphore = new Semaphore({ concurrency });
  assert.strictEqual(semaphore.empty, true);
  for (let i = 1; i <= concurrency; i++) {
    await semaphore.enter();
    assert.strictEqual(semaphore.counter, concurrency - i);
    assert.strictEqual(semaphore.empty, false);
  }
  for (let i = 1; i <= concurrency; i++) {
    semaphore.leave();
    assert.strictEqual(semaphore.counter, i);
  }
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore: default size rejects when all slots are taken', async () => {
  const semaphore = new Semaphore({ concurrency: 1 });
  await semaphore.enter();
  await assert.rejects(semaphore.enter(), {
    message: 'Semaphore queue is full',
  });
  assert.strictEqual(semaphore.counter, 0);
  semaphore.leave();
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore timeout zero waits without rejecting', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 2, timeout: 0 });
  await semaphore.enter();
  let entered = false;
  const waiting = semaphore.enter().then(() => {
    entered = true;
  });
  await delay(30);
  assert.strictEqual(entered, false);
  semaphore.leave();
  await waiting;
  assert.strictEqual(entered, true);
  semaphore.leave();
});

test('Semaphore timeout', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 2, timeout: 20 });
  await semaphore.enter();
  await assert.rejects(semaphore.enter(), { message: 'Semaphore timeout' });
  assert.strictEqual(semaphore.counter, 0);
  assert.strictEqual(semaphore.pending, 0);
  assert.strictEqual(semaphore.empty, false);
});

test('Semaphore: hand-off, full queue, and waiter timeouts', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 3, timeout: 50 });
  await semaphore.enter();
  const first = semaphore.enter();
  const rest = [semaphore.enter(), semaphore.enter()];
  assert.strictEqual(semaphore.pending, 3);
  await assert.rejects(semaphore.enter(), {
    message: 'Semaphore queue is full',
  });
  semaphore.leave();
  await first;
  const expected = { message: 'Semaphore timeout' };
  await Promise.all(rest.map((waiting) => assert.rejects(waiting, expected)));
  assert.strictEqual(semaphore.counter, 0);
  assert.strictEqual(semaphore.pending, 0);
});

test('Semaphore real life usage', async () => {
  const semaphore = new Semaphore({ concurrency, size: 4, timeout: 1500 });
  let completed = 0;
  let rejected = 0;
  const useSemaphore = async () => {
    try {
      await semaphore.enter();
    } catch {
      rejected++;
      return;
    }
    try {
      await delay(50);
      completed++;
    } finally {
      semaphore.leave();
    }
  };
  const promises = [];
  for (let index = 1; index <= 20; index++) {
    promises.push(useSemaphore());
  }
  await Promise.all(promises);
  assert.strictEqual(completed, 7);
  assert.strictEqual(rejected, 13);
  assert.strictEqual(semaphore.empty, true);
  assert.strictEqual(semaphore.pending, 0);
  assert.strictEqual(semaphore.counter, concurrency);
});

test('Semaphore: over-release throws and preserves counter', () => {
  const semaphore = new Semaphore({ concurrency: 1 });
  assert.throws(() => {
    semaphore.leave();
  }, /Semaphore over-release/);
  assert.strictEqual(semaphore.counter, 1);
});

test('Semaphore: timeout zero never creates 0ms expiry', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const semaphore = new Semaphore({ concurrency: 1, size: 1, timeout: 0 });
  await semaphore.enter();
  let entered = false;
  const waiting = semaphore.enter().then(() => {
    entered = true;
  });
  t.mock.timers.tick(1000);
  await Promise.resolve();
  assert.strictEqual(entered, false);
  assert.strictEqual(semaphore.pending, 1);
  semaphore.leave();
  await waiting;
  semaphore.leave();
  t.mock.timers.reset();
});

test('Semaphore: FIFO handoff', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 3, timeout: 0 });
  await semaphore.enter();
  const order = [];
  const first = semaphore.enter().then(() => {
    order.push('A');
  });
  const second = semaphore.enter().then(() => {
    order.push('B');
  });
  const third = semaphore.enter().then(() => {
    order.push('C');
  });
  semaphore.leave();
  await first;
  semaphore.leave();
  await second;
  semaphore.leave();
  await third;
  assert.deepStrictEqual(order, ['A', 'B', 'C']);
  semaphore.leave();
});

test('Semaphore: timeouts remove specific waiter', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const semaphore = new Semaphore({ concurrency: 1, size: 2, timeout: 100 });
  await semaphore.enter();
  const first = semaphore.enter();
  t.mock.timers.tick(50);
  let secondDone = false;
  const second = semaphore.enter().then(() => {
    secondDone = true;
  });
  t.mock.timers.tick(50);
  await assert.rejects(first, { message: 'Semaphore timeout' });
  assert.strictEqual(secondDone, false);
  assert.strictEqual(semaphore.pending, 1);
  semaphore.leave();
  await second;
  assert.strictEqual(secondDone, true);
  semaphore.leave();
  t.mock.timers.reset();
});

test('Semaphore: queue capacity enforced', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 2, timeout: 0 });
  await semaphore.enter();
  const waiting = semaphore.enter();
  semaphore.enter();
  await assert.rejects(semaphore.enter(), {
    message: 'Semaphore queue is full',
  });
  semaphore.leave();
  await waiting;
  semaphore.leave();
  semaphore.leave();
});

test('Semaphore: invalid options rejected', () => {
  const invalidConcurrency = [0, -1, 1.5, Number.NaN, Infinity];
  for (let i = 0; i < invalidConcurrency.length; i++) {
    const concurrency = invalidConcurrency[i];
    assert.throws(
      () => new Semaphore({ concurrency }),
      /Semaphore concurrency/,
    );
  }
  assert.throws(() => new Semaphore({ concurrency: 1, size: -1 }), /size/);
  assert.throws(() => new Semaphore({ concurrency: 1, size: 1.5 }), /size/);
  assert.throws(
    () => new Semaphore({ concurrency: 1, timeout: -1 }),
    /timeout/,
  );
  assert.throws(
    () => new Semaphore({ concurrency: 1, timeout: Number.NaN }),
    /timeout/,
  );
  assert.throws(
    () => new Semaphore({ concurrency: 1, timeout: Infinity }),
    /timeout/,
  );
});

test('Semaphore: high contention returns to empty', async () => {
  const semaphore = new Semaphore({ concurrency: 8, size: 1000, timeout: 0 });
  const tasks = [];
  for (let i = 0; i < 1000; i++) {
    tasks.push(
      (async () => {
        await semaphore.enter();
        try {
          await Promise.resolve();
        } finally {
          semaphore.leave();
        }
      })(),
    );
  }
  await Promise.all(tasks);
  assert.strictEqual(semaphore.counter, 8);
  assert.strictEqual(semaphore.pending, 0);
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore: no duplicate handoff after timeout', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const semaphore = new Semaphore({ concurrency: 1, size: 1, timeout: 100 });
  await semaphore.enter();
  let settled = 0;
  const waiting = semaphore.enter().then(
    () => {
      settled++;
    },
    () => {
      settled++;
    },
  );
  t.mock.timers.tick(100);
  semaphore.leave();
  await waiting;
  assert.strictEqual(settled, 1);
  assert.strictEqual(semaphore.counter, 1);
  t.mock.timers.reset();
});

test('Semaphore: run holds the slot until work settles', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 1 });
  const order = [];
  const job = semaphore.run(async () => {
    order.push('first');
    await Promise.resolve();
    order.push('end');
    throw new Error('failed');
  });
  const next = semaphore.run(() => {
    order.push('second');
    return 42;
  });
  assert.strictEqual(semaphore.pending, 1);
  await assert.rejects(job, /failed/);
  assert.strictEqual(await next, 42);
  assert.deepStrictEqual(order, ['first', 'end', 'second']);
  await assert.rejects(
    semaphore.run(() => {
      throw new Error('sync');
    }),
    /sync/,
  );
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore: cancellation unlinks middle and tail waiters', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const semaphore = new Semaphore({ concurrency: 1, size: 3, timeout: 50 });
  const controller = new AbortController();
  await semaphore.enter();
  const first = semaphore.enter();
  const second = semaphore.enter(controller.signal);
  const third = semaphore.enter(controller.signal);
  const reason = new Error('stop');
  controller.abort(reason);
  await assert.rejects(second, (error) => error === reason);
  await assert.rejects(third, (error) => error === reason);
  assert.strictEqual(semaphore.pending, 1);
  const last = semaphore.enter();
  semaphore.leave();
  await first;
  assert.strictEqual(semaphore.pending, 1);
  semaphore.leave();
  await last;
  semaphore.leave();
  t.mock.timers.tick(100);
  await assert.rejects(semaphore.enter(controller.signal), /stop/);
  assert.strictEqual(semaphore.pending, 0);
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore: handoff removes abort listeners and timers', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const semaphore = new Semaphore({ concurrency: 1, size: 1, timeout: 20 });
  const controller = new AbortController();
  await semaphore.enter();
  const waiting = semaphore.enter(controller.signal);
  semaphore.leave();
  controller.abort();
  t.mock.timers.tick(50);
  await waiting;
  assert.strictEqual(semaphore.counter, 0);
  assert.strictEqual(semaphore.pending, 0);
  semaphore.leave();
  assert.strictEqual(semaphore.empty, true);
});

test('Semaphore: run skips the task aborted at the hand-off', async () => {
  const semaphore = new Semaphore({ concurrency: 1, size: 1 });
  const controller = new AbortController();
  const reason = new Error('stop');
  let calls = 0;
  await semaphore.enter();
  const running = semaphore.run(() => void calls++, controller.signal);
  semaphore.leave();
  controller.abort(reason);
  await assert.rejects(running, (error) => error === reason);
  assert.strictEqual(calls, 0);
  assert.strictEqual(semaphore.empty, true);
});
