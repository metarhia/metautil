'use strict';

const { untilAborted } = require('..');

const sentinel = new Error('sentinel');

const ac = new AbortController();
let rejectLate;
const late = new Promise((resolve, reject) => {
  rejectLate = reject;
});
untilAborted(late, ac.signal).catch((error) => {
  if (error !== ac.signal.reason) process.exit(1);
  rejectLate(sentinel);
});
ac.abort();

const aborted = AbortSignal.abort();
untilAborted(Promise.reject(sentinel), aborted).catch((error) => {
  if (error !== aborted.reason) process.exit(1);
});
