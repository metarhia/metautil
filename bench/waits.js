'use strict';

const handoff = (name, create, size, timeout) => {
  const ops = 65536;
  const run = async () => {
    const { gate, acquire, release } = create(size, timeout);
    const waiting = new Array(size);
    let held = await acquire();
    for (let i = 0; i < ops; i += size) {
      for (let j = 0; j < size; j++) waiting[j] = acquire();
      for (let j = 0; j < size; j++) {
        release(held);
        held = await waiting[j];
      }
    }
    release(held);
    return gate;
  };
  const mode = timeout ? 'timed' : 'queue';
  return { name: `${name}.${mode}-${size}`, ops, run, retain: run };
};

const rejectBatch = (name, create, mode) => {
  const ops = 4096;
  const run = async () => {
    const timeout = mode === 'timeout' ? 1 : 60000;
    const { gate, acquire, release } = create(ops, timeout);
    const held = await acquire();
    const waiting = Array.from({ length: ops }, acquire);
    const done = Promise.allSettled(waiting);
    if (mode === 'cancel') gate.cancelPending();
    await done;
    release(held);
    return gate;
  };
  return { name: `${name}.${mode}`, ops, run, retain: run };
};

const waitCases = (name, create, { cancelPending }) => {
  const cases = [];
  for (const size of [64, 16384]) {
    if (name !== 'impress') cases.push(handoff(name, create, size, 0));
    cases.push(handoff(name, create, size, 60000));
  }
  if (cancelPending) cases.push(rejectBatch(name, create, 'cancel'));
  cases.push(rejectBatch(name, create, 'timeout'));
  return cases;
};

module.exports = { waitCases };
