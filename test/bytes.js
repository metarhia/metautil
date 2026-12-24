'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const { bytesToHex, hexToBytes } = require('..');

// Deterministic generator, so a failure is reproducible
const createRandom = (seed) => {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * max);
  };
};

const randomBytes = (random, length) => {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = random(256);
  return bytes;
};

const isPlainBytes = (value) =>
  Object.getPrototypeOf(value) === Uint8Array.prototype;

// Large values are compared to a boolean: the diff that a failed
// assertion builds for a long array or string can exhaust the memory
const sameBytes = (actual, expected) =>
  actual !== null && Buffer.compare(actual, expected) === 0;

const NOT_BYTES = [
  undefined,
  null,
  0,
  'ff',
  [1, 2],
  { length: 1, 0: 1 },
  new ArrayBuffer(2),
  new DataView(new ArrayBuffer(2)),
  new Uint8ClampedArray(2),
  new Int8Array(2),
  new Uint16Array(2),
  Object.setPrototypeOf({ length: 1, 0: 1 }, Uint8Array.prototype),
];

const NOT_TEXT = [
  undefined,
  null,
  0,
  255,
  true,
  ['00'],
  { length: 2 },
  Buffer.from('00'),
  new String('00'),
];

test('Bytes: bytesToHex writes two lowercase digits per byte', () => {
  assert.equal(bytesToHex(new Uint8Array(0)), '');
  assert.equal(bytesToHex(Uint8Array.of(0)), '00');
  assert.equal(bytesToHex(Uint8Array.of(0, 15, 255)), '000fff');
  assert.equal(bytesToHex(Uint8Array.of(0xde, 0xad, 0xbe, 0xef)), 'deadbeef');
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  const hex = bytesToHex(all);
  assert.equal(hex, Buffer.from(all).toString('hex'));
  assert.equal(hex, hex.toLowerCase());
  assert.equal(hex.length, 512);
});

test('Bytes: bytesToHex reads a Buffer, a subarray and another realm', () => {
  assert.equal(bytesToHex(Buffer.from([1, 171])), '01ab');
  const part = Uint8Array.of(9, 1, 171, 9).subarray(1, 3);
  assert.equal(bytesToHex(part), '01ab');
  const foreign = vm.runInNewContext('new Uint8Array([1, 171])');
  assert.equal(foreign instanceof Uint8Array, false);
  assert.equal(bytesToHex(foreign), '01ab');
});

test('Bytes: bytesToHex refuses anything but a Uint8Array', () => {
  for (const value of NOT_BYTES) {
    assert.throws(() => bytesToHex(value), {
      name: 'TypeError',
      message: 'bytesToHex expects a Uint8Array',
    });
  }
  assert.throws(() => bytesToHex(), TypeError);
});

test('Bytes: bytesToHex encodes 4 MiB in a small heap', () => {
  const script = `
    const { bytesToHex } = require(process.argv[1]);
    const bytes = Buffer.alloc(4 * 1024 * 1024, 'metautil');
    const isSame = bytesToHex(bytes) === bytes.toString('hex');
    process.exitCode = isSame ? 0 : 1;
  `;
  const main = require.resolve('..');
  const args = ['--max-old-space-size=64', '-e', script, main];
  const { status } = spawnSync(process.execPath, args, { stdio: 'ignore' });
  assert.equal(status, 0);
});

test('Bytes: hexToBytes decodes canonical text', () => {
  const empty = hexToBytes('');
  assert.equal(isPlainBytes(empty), true);
  assert.equal(empty.length, 0);
  assert.deepEqual(hexToBytes('00'), Uint8Array.of(0));
  assert.deepEqual(hexToBytes('000fff'), Uint8Array.of(0, 15, 255));
  assert.deepEqual(hexToBytes('deadbeef'), Uint8Array.of(222, 173, 190, 239));
  const digits = '0123456789abcdef';
  const expected = new Uint8Array(Buffer.from(digits, 'hex'));
  assert.deepEqual(hexToBytes(digits), expected);
  const bytes = hexToBytes('0a');
  assert.equal(isPlainBytes(bytes), true);
  assert.equal(bytes.byteOffset, 0);
  assert.equal(bytes.buffer.byteLength, 1);
});

test('Bytes: hexToBytes returns null for malformed text', () => {
  const malformed = [
    '0',
    '000',
    'A0',
    '0A',
    'FF',
    'Ff',
    '000FFF',
    'g0',
    '0g',
    '0x',
    '0x00',
    ' 00',
    '00 ',
    '0 0',
    '00\n',
    '\t0',
    '+1',
    '-1',
    '1.',
    '1E',
    '1h',
    '0_',
    '/0',
    ':0',
    '`0',
    '\u0000\u0000',
    '\uff10\uff10',
    '\u0660\u0660',
    '0\ud83d\ude00',
    '\u0130\u0130',
  ];
  for (const text of malformed) {
    assert.equal(hexToBytes(text), null, JSON.stringify(text));
  }
});

test('Bytes: hexToBytes returns null for a non-string', () => {
  for (const value of NOT_TEXT) assert.equal(hexToBytes(value), null);
  assert.equal(hexToBytes(), null);
});

test('Bytes: hexToBytes accepts exactly 0-9 and a-f in both positions', () => {
  const digits = '0123456789abcdef';
  for (let code = 0; code < 0x10000; code++) {
    const char = String.fromCharCode(code);
    const value = digits.indexOf(char);
    const high = hexToBytes(`${char}0`);
    const low = hexToBytes(`0${char}`);
    if (value < 0) {
      assert.equal(high, null, `high ${code}`);
      assert.equal(low, null, `low ${code}`);
    } else {
      assert.deepEqual(high, Uint8Array.of(value << 4), `high ${code}`);
      assert.deepEqual(low, Uint8Array.of(value), `low ${code}`);
    }
  }
});

test('Bytes: hex codec round trips and matches Buffer', () => {
  const random = createRandom(1);
  for (let i = 0; i < 300; i++) {
    const bytes = randomBytes(random, random(200));
    const hex = bytesToHex(bytes);
    assert.equal(hex, Buffer.from(bytes).toString('hex'));
    assert.deepEqual(hexToBytes(hex), bytes);
    assert.equal(bytesToHex(hexToBytes(hex)), hex);
  }
  const large = randomBytes(random, 70000);
  assert.equal(sameBytes(hexToBytes(bytesToHex(large)), large), true);
});

test('Bytes: hexToBytes has one text per byte sequence', () => {
  const random = createRandom(2);
  for (let i = 0; i < 100; i++) {
    const hex = bytesToHex(randomBytes(random, 1 + random(32)));
    const upper = hex.toUpperCase();
    if (upper !== hex) assert.equal(hexToBytes(upper), null, upper);
    assert.equal(hexToBytes(`${hex}0`), null);
    assert.equal(hexToBytes(hex.slice(1)), null);
  }
});
