'use strict';

// Run with --expose-gc

const { getEventListeners } = require('node:events');
const { untilAborted, anySignal } = require('..');

const DEADLINE = 50;
const LIMIT = 3000;

const never = () => new Promise(() => {});
const long = new AbortController();
const inline = () => anySignal(long.signal, AbortSignal.timeout(DEADLINE));

const nested = () => anySignal(new AbortController().signal, inline());

const collectUntil = async (check) => {
  const end = performance.now() + LIMIT;
  while (performance.now() < end) {
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    // Goes before the check: WeakRef.deref keeps its target for the turn.
    global.gc();
    if (check()) return true;
  }
  return false;
};

// Nothing but the pending wait refers to the combined signal or the task.
const waitAborts = (create) => {
  let error = null;
  untilAborted(never(), create()).catch((reason) => {
    error = reason;
  });
  return collectUntil(() => error?.name === 'TimeoutError');
};

const idleSignalAborts = () => {
  const signal = inline();
  return collectUntil(() => signal.aborted);
};

const settledWaitsAreCollected = async () => {
  const refs = [];
  const wait = async (task) => {
    const signal = anySignal(long.signal, new AbortController().signal);
    refs.push(new WeakRef(signal));
    await untilAborted(task, signal);
  };
  for (let i = 0; i < 5; i++) await wait(i);
  return collectUntil(() => refs.every((ref) => ref.deref() === undefined));
};

const checks = {
  wait: () => waitAborts(inline),
  nested: () => waitAborts(nested),
  idle: idleSignalAborts,
  settled: settledWaitsAreCollected,
  listeners: () => getEventListeners(long.signal, 'abort').length === 0,
};

const main = async () => {
  const failed = [];
  for (const [name, check] of Object.entries(checks)) {
    const passed = await check();
    if (!passed) failed.push(name);
  }
  console.log(failed.length === 0 ? 'ok' : `failed: ${failed.join(', ')}`);
};

main();
