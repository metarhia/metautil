'use strict';

const assert = require('node:assert');

const testRandom = (random) => {
  assert.strictEqual(random(100, 100), 100);
  assert.strictEqual(random(-100, -100), -100);
  assert.strictEqual(random(0, 0), 0);
  // Enough draws to refill the 1024-value prefetch buffer.
  for (let i = 0; i < 400; i++) {
    const fraction = random();
    assert(fraction >= 0 && fraction < 1);
    const upTo = random(100);
    assert(Number.isInteger(upTo) && upTo >= 0 && upTo <= 100);
    const between = random(100, 200);
    assert(Number.isInteger(between) && between >= 100 && between <= 200);
  }
};

module.exports = { testRandom };
