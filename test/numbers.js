'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isIntegerInRange } = require('..');

const MAX = Number.MAX_SAFE_INTEGER;
const MIN = Number.MIN_SAFE_INTEGER;

test('Numbers: isIntegerInRange defaults to 0..MAX_SAFE_INTEGER', () => {
  assert.equal(isIntegerInRange(0), true);
  assert.equal(isIntegerInRange(1), true);
  assert.equal(isIntegerInRange(1_700_000_000_000), true);
  assert.equal(isIntegerInRange(MAX), true);
  assert.equal(isIntegerInRange(-1), false);
  assert.equal(isIntegerInRange(MIN), false);
  assert.equal(isIntegerInRange(), false);
});

test('Numbers: isIntegerInRange uses the default for undefined bounds', () => {
  assert.equal(isIntegerInRange(5, undefined, 10), true);
  assert.equal(isIntegerInRange(-5, undefined, 10), false);
  assert.equal(isIntegerInRange(11, undefined, 10), false);
  assert.equal(isIntegerInRange(MAX, 1, undefined), true);
  assert.equal(isIntegerInRange(0, 1, undefined), false);
});

test('Numbers: isIntegerInRange includes both bounds', () => {
  assert.equal(isIntegerInRange(1, 1, 65535), true);
  assert.equal(isIntegerInRange(65535, 1, 65535), true);
  assert.equal(isIntegerInRange(8000, 1, 65535), true);
  assert.equal(isIntegerInRange(0, 1, 65535), false);
  assert.equal(isIntegerInRange(65536, 1, 65535), false);
  assert.equal(isIntegerInRange(7, 7, 7), true);
  assert.equal(isIntegerInRange(6, 7, 7), false);
  assert.equal(isIntegerInRange(8, 7, 7), false);
});

test('Numbers: isIntegerInRange supports negative ranges', () => {
  assert.equal(isIntegerInRange(-5, -10, 10), true);
  assert.equal(isIntegerInRange(-10, -10, -1), true);
  assert.equal(isIntegerInRange(-1, -10, -1), true);
  assert.equal(isIntegerInRange(0, -10, -1), false);
  assert.equal(isIntegerInRange(-11, -10, -1), false);
  assert.equal(isIntegerInRange(MIN, MIN), true);
  assert.equal(isIntegerInRange(MIN, MIN, MIN), true);
});

test('Numbers: isIntegerInRange accepts infinite bounds', () => {
  assert.equal(isIntegerInRange(MIN, -Infinity), true);
  assert.equal(isIntegerInRange(MAX, -Infinity, Infinity), true);
  assert.equal(isIntegerInRange(0, 0, Infinity), true);
  assert.equal(isIntegerInRange(Infinity, 0, Infinity), false);
  assert.equal(isIntegerInRange(-Infinity, -Infinity, Infinity), false);
  assert.equal(isIntegerInRange(5, Infinity), false);
  assert.equal(isIntegerInRange(5, 0, -Infinity), false);
});

test('Numbers: isIntegerInRange accepts fractional bounds', () => {
  assert.equal(isIntegerInRange(1, 0.5, 2.5), true);
  assert.equal(isIntegerInRange(2, 0.5, 2.5), true);
  assert.equal(isIntegerInRange(0, 0.5, 2.5), false);
  assert.equal(isIntegerInRange(3, 0.5, 2.5), false);
  assert.equal(isIntegerInRange(1, 1.1, 1.9), false);
});

test('Numbers: isIntegerInRange rejects numbers that are not integers', () => {
  const values = [0.5, -0.5, 1.5, 1e-7, Math.PI, NaN, Infinity, -Infinity];
  for (const value of values) {
    assert.equal(isIntegerInRange(value), false, String(value));
    assert.equal(isIntegerInRange(value, -Infinity, Infinity), false);
  }
});

test('Numbers: isIntegerInRange rejects values that are not numbers', () => {
  const values = ['1', '', '0', ' 5 ', 1n, 0n, true, false, null, undefined];
  values.push([], [1], {}, new Number(1), new Date(0), Symbol('1'), () => 1);
  values.push({ valueOf: () => 1 }, new Uint8Array(1));
  for (const value of values) {
    assert.equal(isIntegerInRange(value), false);
    assert.equal(isIntegerInRange(value, -Infinity, Infinity), false);
  }
});

test('Numbers: isIntegerInRange rejects integers beyond the safe range', () => {
  assert.equal(isIntegerInRange(MAX + 1), false);
  assert.equal(isIntegerInRange(2 ** 53), false);
  assert.equal(isIntegerInRange(1e21), false);
  assert.equal(isIntegerInRange(Number.MAX_VALUE), false);
  assert.equal(isIntegerInRange(MAX + 1, 0, Infinity), false);
  assert.equal(isIntegerInRange(MIN - 1, -Infinity), false);
  assert.equal(isIntegerInRange(-(2 ** 53), -Infinity, Infinity), false);
});

test('Numbers: isIntegerInRange is false for inverted bounds', () => {
  assert.equal(isIntegerInRange(5, 10, 0), false);
  assert.equal(isIntegerInRange(0, 10, 0), false);
  assert.equal(isIntegerInRange(10, 10, 0), false);
  assert.equal(isIntegerInRange(0, 1, 0), false);
  assert.equal(isIntegerInRange(0, 0, -1), false);
});

test('Numbers: isIntegerInRange is false for NaN bounds', () => {
  assert.equal(isIntegerInRange(5, NaN), false);
  assert.equal(isIntegerInRange(5, 0, NaN), false);
  assert.equal(isIntegerInRange(5, NaN, NaN), false);
  assert.equal(isIntegerInRange(0, NaN, 10), false);
});

test('Numbers: isIntegerInRange is false for non-number bounds', () => {
  const bounds = ['0', '', '10', null, 0n, 10n, true, false, {}, [], [0]];
  bounds.push(Symbol('0'), new Number(0), { valueOf: () => 0 });
  for (const bound of bounds) {
    assert.equal(isIntegerInRange(0, bound), false);
    assert.equal(isIntegerInRange(0, bound, 10), false);
    assert.equal(isIntegerInRange(0, 0, bound), false);
    assert.equal(isIntegerInRange(0, bound, bound), false);
  }
  const explosive = {
    valueOf() {
      throw new Error('Bound was coerced');
    },
  };
  assert.equal(isIntegerInRange(1, explosive, explosive), false);
});

test('Numbers: isIntegerInRange treats -0 as 0', () => {
  assert.equal(isIntegerInRange(-0), true);
  assert.equal(isIntegerInRange(-0, 0, 0), true);
  assert.equal(isIntegerInRange(0, -0, -0), true);
  assert.equal(isIntegerInRange(-0, 1), false);
  assert.equal(isIntegerInRange(-0, -5, -1), false);
});

test('Numbers: isIntegerInRange matches the predicates it replaces', () => {
  const MAX_TIMEOUT = 2147483647;
  const isNatural = (value) => Number.isSafeInteger(value) && value >= 0;
  const isCount = (value, max = MAX) =>
    Number.isSafeInteger(value) && value >= 0 && value <= max;
  const isSeq = (value) => Number.isSafeInteger(value) && value > 0;
  const isTimeout = (value) =>
    Number.isInteger(value) && value >= 0 && value <= MAX_TIMEOUT;
  const values = [-2, -1, -0, 0, 1, 2, 63, 64, 65, 0.5, NaN, Infinity];
  values.push(MAX_TIMEOUT - 1, MAX_TIMEOUT, MAX_TIMEOUT + 1, MAX, MAX + 1);
  values.push(MIN, '1', 1n, null, undefined, true, [], {});
  for (const value of values) {
    assert.equal(isIntegerInRange(value), isNatural(value));
    assert.equal(isIntegerInRange(value, 0, 64), isCount(value, 64));
    assert.equal(isIntegerInRange(value, 0), isCount(value));
    assert.equal(isIntegerInRange(value, 1), isSeq(value));
    assert.equal(isIntegerInRange(value, 0, MAX_TIMEOUT), isTimeout(value));
  }
});
