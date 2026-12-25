'use strict';

const { createRandomSource, toRange } = require('./random.js');

const nextRandom = createRandomSource((bytes) => crypto.getRandomValues(bytes));

const cryptoRandom = (min, max) => toRange(nextRandom(), min, max);

const random = (min, max) => toRange(Math.random(), min, max);

const generateUUID = () => crypto.randomUUID();

const latin1Decoder = new TextDecoder('latin1');

const generateKey = (possible, length) => {
  if (length < 0) return '';
  const base = possible.length;
  if (base < 1) return '';
  const key = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const index = cryptoRandom(0, base - 1);
    key[i] = possible.charCodeAt(index);
  }
  return latin1Decoder.decode(key);
};

module.exports = {
  cryptoRandom,
  random,
  generateUUID,
  generateKey,
};
