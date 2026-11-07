'use strict';

const { collect } = require('..');

const sentinel = new Error('sentinel');
const collector = collect(['a']);
collector.fail(sentinel);

collector.then(
  () => {
    process.exit(1);
  },
  (error) => {
    if (error !== sentinel) process.exit(1);
  },
);
