'use strict';

const { Semaphore } = require('../../metautil.js');

module.exports = [
  {
    name: 'semaphore.uncontended',
    ops: 100000,
    async run() {
      const semaphore = new Semaphore({ concurrency: 8, size: 0, timeout: 0 });
      for (let i = 0; i < 100000; i++) {
        await semaphore.enter();
        semaphore.leave();
      }
      return semaphore.counter;
    },
  },
  {
    name: 'semaphore.queue-64',
    ops: 100000,
    async run() {
      const semaphore = new Semaphore({
        concurrency: 1,
        size: 64,
        timeout: 0,
      });
      await semaphore.enter();
      const waiting = [];
      for (let i = 0; i < 64; i++) waiting.push(semaphore.enter());
      for (let i = 0; i < 64; i++) {
        semaphore.leave();
        await waiting[i];
      }
      semaphore.leave();
      return semaphore.counter;
    },
  },
];
