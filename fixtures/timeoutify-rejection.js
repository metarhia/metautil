'use strict';

const { timeoutify } = require('..');

const sentinel = new Error('sentinel');
const input = Promise.reject(sentinel);

timeoutify(input, 1000).catch((error) => {
  if (error !== sentinel) process.exit(1);
});
