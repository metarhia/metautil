'use strict';

const { waitCases } = require('../waits.js');

const OPS = 100000;
const syncJob = () => 1;
const asyncJob = async () => 1;

const semaphoreCases = (Semaphore, name) => {
  const cases = [];
  const { take, enter, run, cancelPending } = Semaphore.prototype;
  const options = { concurrency: 8 };
  if (take) {
    cases.push({
      name: `${name}.take`,
      ops: OPS,
      run() {
        const semaphore = new Semaphore(options);
        for (let i = 0; i < OPS; i++) {
          semaphore.take();
          semaphore.leave();
        }
        return semaphore.counter;
      },
    });
  }
  if (enter) {
    cases.push({
      name: `${name}.enter`,
      ops: OPS,
      async run() {
        const semaphore = new Semaphore(options);
        for (let i = 0; i < OPS; i++) {
          await semaphore.enter();
          semaphore.leave();
        }
        return semaphore.counter;
      },
    });
  }
  if (run) {
    for (const job of [syncJob, asyncJob]) {
      cases.push({
        name: `${name}.run-${job.name}`,
        ops: OPS,
        async run() {
          const semaphore = new Semaphore(options);
          for (let i = 0; i < OPS; i++) await semaphore.run(job);
          return semaphore.counter;
        },
      });
    }
  }

  const create = (size, timeout) => {
    const gate = new Semaphore({ concurrency: 1, size, timeout });
    return {
      gate,
      acquire: () => (take || enter).call(gate),
      release: () => gate.leave(),
    };
  };
  return cases.concat(waitCases(name, create, { cancelPending }));
};

module.exports = { semaphoreCases };
