'use strict';

const { Semaphore } = require('../../metautil.js');

const queueCase = (size, rounds) => ({
  name: `semaphore.queue-${size}`,
  ops: size * rounds,
  async run() {
    const semaphore = new Semaphore({ concurrency: 1, size });
    const waiting = new Array(size);
    await semaphore.enter();
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < size; i++) waiting[i] = semaphore.enter();
      for (let i = 0; i < size; i++) {
        semaphore.leave();
        await waiting[i];
      }
    }
    semaphore.leave();
    return semaphore.counter;
  },
});

module.exports = [
  {
    name: 'semaphore.uncontended',
    ops: 100000,
    async run() {
      const semaphore = new Semaphore({ concurrency: 8 });
      for (let i = 0; i < 100000; i++) {
        await semaphore.enter();
        semaphore.leave();
      }
      return semaphore.counter;
    },
  },
  queueCase(64, 1024),
  queueCase(16384, 4),
];
