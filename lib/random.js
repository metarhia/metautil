'use strict';

const UINT32_RANGE = 0x100000000;
const RANDOM_BYTES = 1024 * Uint32Array.BYTES_PER_ELEMENT;

// Fractions from a block of random bytes. Platforms differ only in `fill`
const createRandomSource = (fill) => {
  const bytes = new Uint8Array(RANDOM_BYTES);
  const view = new DataView(bytes.buffer);
  let pos = RANDOM_BYTES;
  return () => {
    if (pos === RANDOM_BYTES) {
      fill(bytes);
      pos = 0;
    }
    const fraction = view.getUint32(pos, true) / UINT32_RANGE;
    pos += Uint32Array.BYTES_PER_ELEMENT;
    return fraction;
  };
};

const toRange = (rnd, min, max) => {
  if (min === undefined) return rnd;
  const hasMax = max !== undefined;
  const a = hasMax ? min : 0;
  const b = hasMax ? max : min;
  return a + Math.floor(rnd * (b - a + 1));
};

module.exports = { createRandomSource, toRange };
