'use strict';

// Larger delays overflow the signed 32-bit timer range in Node and browsers.
const validateDuration = (msec, name = 'msec') => {
  if (!Number.isInteger(msec) || msec < 0 || msec > 2147483647) {
    throw new TypeError(`${name} must be an integer from 0 to 2147483647 ms`);
  }
};

module.exports = { validateDuration };
