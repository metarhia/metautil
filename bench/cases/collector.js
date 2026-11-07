'use strict';

const { collect } = require('../../metautil.js');

const completeCase = (keys) => ({
  name: `collector.complete-${keys}`,
  ops: 10000,
  async run() {
    for (let i = 0; i < 10000; i++) {
      const names = [];
      for (let key = 0; key < keys; key++) names.push(`k${key}`);
      const collector = collect(names);
      for (let key = 0; key < keys; key++) collector.set(names[key], key);
      await collector;
    }
    return keys;
  },
});

module.exports = [completeCase(1), completeCase(8), completeCase(64)];
