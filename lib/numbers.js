'use strict';

const isIntegerInRange = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) &&
  typeof min === 'number' &&
  typeof max === 'number' &&
  value >= min &&
  value <= max;

module.exports = { isIntegerInRange };
