'use strict';

const { Pool } = require('../../metautil.js');

const captureCase = (size) => ({
  name: `pool.capture-${size}`,
  ops: 100000,
  async run() {
    const pool = new Pool();
    for (let i = 0; i < size; i++) pool.add(i);
    for (let i = 0; i < 100000; i++) {
      const lease = await pool.capture();
      lease.release();
    }
    return size;
  },
});

module.exports = [captureCase(1), captureCase(8), captureCase(64)];
