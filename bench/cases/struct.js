'use strict';

const { Struct } = require('../../metautil.js');

const User = Struct.mutable('BenchUser', { id: 0, name: '' });

const branchCase = (depth) => ({
  name: `struct.branch-${depth}`,
  ops: 10000,
  run() {
    const root = new User({ id: 1, name: 'root' });
    let current = root;
    for (let i = 0; i < depth; i++) current = current.branch({ name: 'n' });
    let reads = 0;
    for (let i = 0; i < 10000; i++) reads += current.id;
    return reads;
  },
});

module.exports = [
  branchCase(1),
  branchCase(8),
  branchCase(32),
  branchCase(128),
];
