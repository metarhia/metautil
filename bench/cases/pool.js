'use strict';

const { waitCases } = require('../waits.js');

const captureCase = (Pool, name, size) => ({
  name: `${name}.capture-${size}`,
  ops: 100000,
  run() {
    const pool = new Pool();
    for (let i = 0; i < size; i++) pool.add(i);
    for (let i = 0; i < 100000; i++) pool.capture().release();
    return size;
  },
});

const poolCases = (Pool, name) => {
  const create = (size, timeout) => {
    const gate = new Pool({ timeout });
    gate.add(0);
    return {
      gate,
      acquire: () => gate.capture(),
      release: (lease) => lease.release(),
    };
  };
  const cases = [1, 8, 64].map((size) => captureCase(Pool, name, size));
  return cases.concat(waitCases(name, create, Pool.prototype));
};

module.exports = { poolCases };
