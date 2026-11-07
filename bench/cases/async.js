'use strict';

const { timeoutify } = require('../../metautil.js');

const resolved = Promise.resolve(1);
const rejected = Promise.reject(new Error('bench'));
rejected.catch(() => {});

module.exports = [
  {
    name: 'timeoutify.resolved',
    ops: 100000,
    async run() {
      for (let i = 0; i < 100000; i++) await timeoutify(resolved, 1000);
      return 100000;
    },
  },
  {
    name: 'timeoutify.rejected',
    ops: 100000,
    async run() {
      for (let i = 0; i < 100000; i++) {
        await timeoutify(rejected, 1000).catch(() => {});
      }
      return 100000;
    },
  },
];
