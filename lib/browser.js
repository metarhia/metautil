'use strict';

const UINT32_MAX = 0xffffffff;
const BUF_LEN = 1024;

const randomPrefetcher = {
  buf: crypto.getRandomValues(new Uint32Array(BUF_LEN)),
  pos: 0,
  next() {
    if (this.pos === BUF_LEN) {
      crypto.getRandomValues(this.buf);
      this.pos = 0;
    }
    return this.buf[this.pos++] / (UINT32_MAX + 1);
  },
};

const toRange = (rnd, min, max) => {
  if (min === undefined) return rnd;
  const hasMax = max !== undefined;
  const a = hasMax ? min : 0;
  const b = hasMax ? max : min;
  return a + Math.floor(rnd * (b - a + 1));
};

const cryptoRandom = (min, max) => {
  const rnd = randomPrefetcher.next();
  return toRange(rnd, min, max);
};

const random = (min, max) => {
  const rnd = Math.random();
  return toRange(rnd, min, max);
};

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
