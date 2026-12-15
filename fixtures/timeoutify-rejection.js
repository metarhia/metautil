'use strict';

const { timeoutify } = require('..');

const sentinel = new Error('sentinel');
const input = Promise.reject(sentinel);

timeoutify(input, 1000).catch((error) => {
  if (error !== sentinel) process.exit(1);
});

let rejectLate;
const late = new Promise((resolve, reject) => {
  rejectLate = reject;
});
timeoutify(late, 0).catch((error) => {
  if (error.code !== 'ETIMEOUT') process.exit(1);
  rejectLate(sentinel);
});

timeoutify(Promise.reject(sentinel), 2147483648).catch((error) => {
  if (!(error instanceof TypeError)) process.exit(1);
});
