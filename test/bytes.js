'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const {
  bytesToHex,
  hexToBytes,
  bytesToBase64url,
  base64urlToBytes,
  concatBytes,
  toBytes,
} = require('..');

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

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const toBase64url = (bytes) => Buffer.from(bytes).toString('base64url');

test('Bytes: bytesToBase64url uses the URL alphabet without padding', () => {
  assert.equal(bytesToBase64url(new Uint8Array(0)), '');
  const vectors = [
    ['f', 'Zg'],
    ['fo', 'Zm8'],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg'],
    ['fooba', 'Zm9vYmE'],
    ['foobar', 'Zm9vYmFy'],
  ];
  for (const [source, expected] of vectors) {
    const bytes = new TextEncoder().encode(source);
    assert.equal(bytesToBase64url(bytes), expected);
    assert.deepEqual(base64urlToBytes(expected), bytes);
  }
  assert.equal(bytesToBase64url(Uint8Array.of(0)), 'AA');
  assert.equal(bytesToBase64url(Uint8Array.of(0, 0, 0)), 'AAAA');
  assert.equal(bytesToBase64url(Uint8Array.of(251, 255)), '-_8');
  assert.equal(bytesToBase64url(Uint8Array.of(251, 255, 191)), '-_-_');
  const table = new Uint8Array(Buffer.from(BASE64URL, 'base64url'));
  assert.equal(table.length, 48);
  assert.equal(bytesToBase64url(table), BASE64URL);
  assert.deepEqual(base64urlToBytes(BASE64URL), table);
});

test('Bytes: bytesToBase64url matches Buffer for lengths 0..64', () => {
  const random = createRandom(3);
  for (let length = 0; length <= 64; length++) {
    const samples = [
      new Uint8Array(length),
      new Uint8Array(length).fill(255),
      Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 255),
      randomBytes(random, length),
    ];
    for (const bytes of samples) {
      const text = bytesToBase64url(bytes);
      assert.equal(text, toBase64url(bytes));
      assert.equal(text.length, Math.ceil((length * 4) / 3));
      assert.match(text, /^[A-Za-z0-9_-]*$/);
      const decoded = base64urlToBytes(text);
      assert.equal(isPlainBytes(decoded), true);
      assert.equal(decoded.buffer.byteLength, length);
      assert.deepEqual(decoded, bytes);
    }
  }
});

test('Bytes: base64url codec handles a 70000-byte buffer', () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 251);
  const text = bytesToBase64url(bytes);
  assert.equal(text === toBase64url(bytes), true);
  assert.equal(sameBytes(base64urlToBytes(text), bytes), true);
  assert.equal(base64urlToBytes(`${text}=`) === null, true);
  assert.equal(base64urlToBytes(`${text}AAA+`) === null, true);
});

test('Bytes: base64url codec round trips random buffers', () => {
  const random = createRandom(4);
  for (let i = 0; i < 400; i++) {
    const bytes = randomBytes(random, random(300));
    const text = bytesToBase64url(bytes);
    assert.equal(text, toBase64url(bytes));
    assert.deepEqual(base64urlToBytes(text), bytes);
  }
});

test('Bytes: base64url codec round trips short arrays of edge bytes', () => {
  const edges = [0, 1, 2, 3, 15, 16, 63, 64, 127, 128, 191, 192, 252, 255];
  for (let high = 0; high < 256; high++) {
    const one = Uint8Array.of(high);
    assert.deepEqual(base64urlToBytes(bytesToBase64url(one)), one);
    for (const low of edges) {
      const two = Uint8Array.of(high, low);
      assert.deepEqual(base64urlToBytes(bytesToBase64url(two)), two);
      const three = Uint8Array.of(low, high, low);
      assert.deepEqual(base64urlToBytes(bytesToBase64url(three)), three);
    }
  }
});

test('Bytes: bytesToBase64url reads any Uint8Array', () => {
  assert.equal(bytesToBase64url(Buffer.from([251, 255])), '-_8');
  const part = Uint8Array.of(9, 251, 255, 9).subarray(1, 3);
  assert.equal(bytesToBase64url(part), '-_8');
  const foreign = vm.runInNewContext('new Uint8Array([251, 255])');
  assert.equal(bytesToBase64url(foreign), '-_8');
});

test('Bytes: bytesToBase64url refuses anything but a Uint8Array', () => {
  for (const value of NOT_BYTES) {
    assert.throws(() => bytesToBase64url(value), {
      name: 'TypeError',
      message: 'bytesToBase64url expects a Uint8Array',
    });
  }
  assert.throws(() => bytesToBase64url(), TypeError);
});

test('Bytes: base64urlToBytes decodes the empty string', () => {
  const empty = base64urlToBytes('');
  assert.equal(isPlainBytes(empty), true);
  assert.equal(empty.length, 0);
});

test('Bytes: base64urlToBytes returns null for a non-string', () => {
  for (const value of NOT_TEXT) assert.equal(base64urlToBytes(value), null);
  assert.equal(base64urlToBytes(new String('AAAA')), null);
  assert.equal(base64urlToBytes(Buffer.from('AAAA')), null);
  assert.equal(base64urlToBytes(), null);
});

test('Bytes: base64urlToBytes refuses padding and other alphabets', () => {
  const malformed = [
    '=',
    '==',
    'AA==',
    'AAA=',
    'AA=',
    'AAAA====',
    'AAAA=',
    '=AAA',
    'A+8',
    'A/8',
    'AA+/',
    '+_8',
    '-/8',
    'AA ',
    ' AA',
    'A A',
    'AAAA\n',
    'AAAA\r\n',
    '\tAAA',
    'AA\u0000A',
    'AAA.',
    'AAA,',
    'AAA~',
    'AAA%3D',
    'AA\u00e9A',
    'AA\uff21A',
    'AA\ud83d\ude00',
  ];
  for (const text of malformed) {
    assert.equal(base64urlToBytes(text), null, JSON.stringify(text));
  }
});

test('Bytes: base64urlToBytes accepts exactly A-Za-z0-9_- characters', () => {
  for (let code = 0; code < 0x10000; code++) {
    const char = String.fromCharCode(code);
    const digit = BASE64URL.indexOf(char);
    for (const text of [`${char}AAA`, `A${char}AA`, `AAA${char}`]) {
      const decoded = base64urlToBytes(text);
      if (digit < 0) assert.equal(decoded, null, `code ${code}`);
      else assert.equal(decoded.length, 3, `code ${code}`);
    }
  }
});

test('Bytes: base64urlToBytes refuses every length of 4n + 1', () => {
  for (let length = 0; length <= 41; length++) {
    for (const char of ['A', '_', 'z']) {
      const text = char.repeat(length);
      const decoded = base64urlToBytes(text);
      const canonical = toBase64url(Buffer.from(text, 'base64url')) === text;
      if (length % 4 === 1) assert.equal(decoded, null, text);
      if (!canonical) assert.equal(decoded, null, text);
      else assert.equal(decoded.length, Math.floor((length * 3) / 4), text);
    }
  }
  assert.equal(base64urlToBytes('A'), null);
  assert.equal(base64urlToBytes('AAAAA'), null);
  assert.equal(base64urlToBytes('AAAAAAAAA'), null);
});

test('Bytes: base64urlToBytes refuses non-zero unused trailing bits', () => {
  assert.deepEqual(base64urlToBytes('AA'), Uint8Array.of(0));
  assert.equal(base64urlToBytes('AB'), null);
  assert.equal(base64urlToBytes('AP'), null);
  assert.deepEqual(base64urlToBytes('AQ'), Uint8Array.of(1));
  assert.equal(base64urlToBytes('_x'), null);
  assert.deepEqual(base64urlToBytes('_w'), Uint8Array.of(255));
  assert.deepEqual(base64urlToBytes('AAA'), Uint8Array.of(0, 0));
  assert.equal(base64urlToBytes('AAB'), null);
  assert.equal(base64urlToBytes('AAD'), null);
  assert.deepEqual(base64urlToBytes('AAE'), Uint8Array.of(0, 1));
  assert.equal(base64urlToBytes('-_9'), null);
  assert.equal(base64urlToBytes('AAAAAB'), null);
  assert.equal(base64urlToBytes('AAAAAAB'), null);
  assert.deepEqual(base64urlToBytes('AAAB'), Uint8Array.of(0, 0, 1));
});

// Buffer is lenient: the reference for canonical text is a re-encoding
test('Bytes: base64urlToBytes has one text per byte sequence', () => {
  const seen = new Set();
  for (let a = 0; a < 64; a++) {
    for (let b = 0; b < 64; b++) {
      const pair = BASE64URL[a] + BASE64URL[b];
      const bytes = base64urlToBytes(pair);
      assert.equal(bytes !== null, (b & 15) === 0, pair);
      if (bytes !== null) {
        assert.equal(bytesToBase64url(bytes), pair);
        assert.equal(bytes[0], Buffer.from(pair, 'base64url')[0]);
        seen.add(bytes[0]);
      }
      for (let c = 0; c < 64; c++) {
        const triple = pair + BASE64URL[c];
        const decoded = base64urlToBytes(triple);
        const accepted = decoded !== null;
        if (accepted !== ((c & 3) === 0)) assert.fail(triple);
        if (accepted && bytesToBase64url(decoded) !== triple) {
          assert.fail(triple);
        }
      }
    }
  }
  assert.equal(seen.size, 256);
});

test('Bytes: base64urlToBytes agrees with the xxii.chat vectors', () => {
  const vectors = [
    { text: '', length: 0 },
    { text: 'AA', length: 1 },
    { text: 'AAAA', length: 3 },
    { text: '-_8', length: 2 },
    { text: 'AB', length: -1 },
    { text: 'AA==', length: -1 },
    { text: 'A', length: -1 },
    { text: 'AAAAA', length: -1 },
    { text: 'A+8', length: -1 },
    { text: 'A/8', length: -1 },
    { text: 'AA ', length: -1 },
  ];
  for (const { text, length } of vectors) {
    const bytes = base64urlToBytes(text);
    if (length < 0) {
      assert.equal(bytes, null, text);
      continue;
    }
    assert.equal(bytes.length, length, text);
    assert.equal(bytesToBase64url(bytes), text);
  }
});

test('Bytes: concatBytes joins parts in order', () => {
  const a = Uint8Array.of(1, 2);
  const b = Uint8Array.of(3);
  const c = Uint8Array.of(4, 5, 6);
  assert.deepEqual(concatBytes(a, b), Uint8Array.of(1, 2, 3));
  assert.deepEqual(concatBytes(b, a), Uint8Array.of(3, 1, 2));
  assert.deepEqual(concatBytes(a, b, c), Uint8Array.of(1, 2, 3, 4, 5, 6));
  assert.deepEqual(concatBytes(a, a, a), Uint8Array.of(1, 2, 1, 2, 1, 2));
  const empty = new Uint8Array(0);
  assert.deepEqual(concatBytes(empty, a, empty, b, empty), concatBytes(a, b));
  assert.deepEqual(concatBytes(empty, empty), empty);
  assert.deepEqual(a, Uint8Array.of(1, 2));
});

test('Bytes: concatBytes always returns a new plain Uint8Array', () => {
  const none = concatBytes();
  assert.equal(isPlainBytes(none), true);
  assert.equal(none.length, 0);
  assert.notEqual(concatBytes(), none);

  const source = Uint8Array.of(1, 2, 3);
  const copy = concatBytes(source);
  assert.notEqual(copy, source);
  assert.notEqual(copy.buffer, source.buffer);
  assert.deepEqual(copy, source);
  copy[0] = 9;
  assert.equal(source[0], 1);

  const empty = new Uint8Array(0);
  assert.notEqual(concatBytes(empty), empty);

  const joined = concatBytes(Buffer.from([1]), Buffer.from([2]));
  assert.equal(isPlainBytes(joined), true);
  assert.equal(Buffer.isBuffer(joined), false);
  assert.equal(joined.byteOffset, 0);
  assert.equal(joined.buffer.byteLength, 2);
  assert.deepEqual(joined, Uint8Array.of(1, 2));
});

test('Bytes: concatBytes reads only the bytes a part views', () => {
  const backing = Uint8Array.of(9, 1, 2, 9, 3, 9);
  const first = backing.subarray(1, 3);
  const second = new Uint8Array(backing.buffer, 4, 1);
  assert.deepEqual(concatBytes(first, second), Uint8Array.of(1, 2, 3));
  const pooled = Buffer.from('ab');
  assert.deepEqual(concatBytes(pooled, pooled), Uint8Array.of(97, 98, 97, 98));
});

// Impress runs application code in vm contexts: instanceof fails there
test('Bytes: concatBytes accepts parts from another realm', () => {
  const foreign = vm.runInNewContext('new Uint8Array([1, 2])');
  assert.equal(foreign instanceof Uint8Array, false);
  const joined = concatBytes(foreign, Uint8Array.of(3), foreign);
  assert.equal(isPlainBytes(joined), true);
  assert.deepEqual(joined, Uint8Array.of(1, 2, 3, 1, 2));
  const wide = vm.runInNewContext('new Uint16Array([1, 2])');
  assert.throws(() => concatBytes(wide), TypeError);
});

test('Bytes: concatBytes refuses a part that is not a Uint8Array', () => {
  const part = Uint8Array.of(1);
  const expected = {
    name: 'TypeError',
    message: 'concatBytes expects Uint8Array parts',
  };
  for (const value of NOT_BYTES) {
    assert.throws(() => concatBytes(value), expected);
    assert.throws(() => concatBytes(value, part), expected);
    assert.throws(() => concatBytes(part, value, part), expected);
    assert.throws(() => concatBytes(part, part, value), expected);
  }
  assert.throws(() => concatBytes([part, part]), expected);
  assert.throws(() => concatBytes(Uint16Array.of(0x0102)), expected);
  assert.throws(() => concatBytes(part, [256, 257]), expected);
});

test('Bytes: concatBytes matches Buffer.concat', () => {
  const random = createRandom(5);
  for (let i = 0; i < 200; i++) {
    const parts = [];
    const count = random(8);
    for (let j = 0; j < count; j++) parts.push(randomBytes(random, random(40)));
    const expected = new Uint8Array(Buffer.concat(parts));
    assert.deepEqual(concatBytes(...parts), expected);
  }
  const many = Array.from({ length: 1000 }, (_, i) => Uint8Array.of(i & 255));
  const joined = concatBytes(...many);
  assert.equal(joined.length, 1000);
  assert.equal(joined[999], 999 & 255);
});

const detach = (buffer) => {
  structuredClone(buffer, { transfer: [buffer] });
};

test('Bytes: toBytes returns a Uint8Array as is', () => {
  const bytes = Uint8Array.of(1, 2, 3);
  assert.equal(toBytes(bytes), bytes);
  const part = bytes.subarray(1);
  assert.equal(toBytes(part), part);
  const buffer = Buffer.from('ab');
  assert.equal(toBytes(buffer), buffer);
  const empty = new Uint8Array(0);
  assert.equal(toBytes(empty), empty);
  const foreign = vm.runInNewContext('new Uint8Array([1, 2])');
  assert.equal(foreign instanceof Uint8Array, false);
  assert.equal(toBytes(foreign), foreign);
});

test('Bytes: toBytes views the bytes of another typed array', () => {
  const words = new Uint16Array([0x0201, 0x0403, 0x0605]).subarray(1);
  const bytes = toBytes(words);
  assert.equal(isPlainBytes(bytes), true);
  assert.equal(bytes.buffer, words.buffer);
  assert.equal(bytes.byteOffset, 2);
  assert.equal(bytes.length, 4);
  const littleEndian = new Uint8Array(Uint16Array.of(1).buffer)[0] === 1;
  const expected = littleEndian ? [3, 4, 5, 6] : [4, 3, 6, 5];
  assert.deepEqual(Array.from(bytes), expected);
  bytes.fill(0);
  assert.deepEqual(Array.from(words), [0, 0]);

  const types = [
    Int8Array,
    Uint8ClampedArray,
    Int16Array,
    Uint16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    BigInt64Array,
    BigUint64Array,
  ];
  for (const TypedArray of types) {
    const { name, BYTES_PER_ELEMENT } = TypedArray;
    const array = new TypedArray(new ArrayBuffer(32), 8, 2);
    const view = toBytes(array);
    assert.equal(isPlainBytes(view), true, name);
    assert.equal(view.buffer, array.buffer, name);
    assert.equal(view.byteOffset, 8, name);
    assert.equal(view.length, 2 * BYTES_PER_ELEMENT, name);
  }
});

test('Bytes: toBytes views the bytes of a DataView', () => {
  const buffer = Uint8Array.of(9, 1, 2, 3, 9).buffer;
  const data = new DataView(buffer, 1, 3);
  const bytes = toBytes(data);
  assert.equal(isPlainBytes(bytes), true);
  assert.equal(bytes.buffer, buffer);
  assert.equal(bytes.byteOffset, 1);
  assert.deepEqual(bytes, Uint8Array.of(1, 2, 3));
  bytes[0] = 7;
  assert.equal(data.getUint8(0), 7);
  assert.equal(toBytes(new DataView(new ArrayBuffer(0))).length, 0);
});

test('Bytes: toBytes wraps an ArrayBuffer without copying', () => {
  const buffer = Uint8Array.of(1, 2, 3).buffer;
  const bytes = toBytes(buffer);
  assert.equal(isPlainBytes(bytes), true);
  assert.equal(bytes.buffer, buffer);
  assert.equal(bytes.byteOffset, 0);
  assert.deepEqual(bytes, Uint8Array.of(1, 2, 3));
  bytes[0] = 7;
  assert.equal(new Uint8Array(buffer)[0], 7);
  assert.equal(toBytes(new ArrayBuffer(0)).length, 0);
  assert.equal(bytesToHex(toBytes(buffer)), '070203');
});

test('Bytes: toBytes wraps a SharedArrayBuffer without copying', () => {
  const shared = new SharedArrayBuffer(4);
  const bytes = toBytes(shared);
  assert.equal(isPlainBytes(bytes), true);
  assert.equal(bytes.buffer, shared);
  assert.equal(bytes.length, 4);
  bytes[3] = 5;
  assert.equal(new Uint8Array(shared)[3], 5);
  const words = new Uint16Array(shared, 2, 1);
  assert.equal(toBytes(words).buffer, shared);
  assert.equal(toBytes(words).byteOffset, 2);
});

// Impress runs application code in vm contexts: instanceof fails there
test('Bytes: toBytes accepts binary data from another realm', () => {
  const context = vm.createContext({});
  const run = (code) => vm.runInContext(code, context);
  const buffer = run('new Uint8Array([1, 2, 3, 4]).buffer');
  assert.equal(buffer instanceof ArrayBuffer, false);
  const fromBuffer = toBytes(buffer);
  assert.equal(isPlainBytes(fromBuffer), true);
  assert.equal(fromBuffer.buffer, buffer);
  assert.deepEqual(fromBuffer, Uint8Array.of(1, 2, 3, 4));

  const shared = run('new SharedArrayBuffer(3)');
  assert.equal(shared instanceof SharedArrayBuffer, false);
  assert.equal(toBytes(shared).buffer, shared);
  assert.equal(toBytes(shared).length, 3);

  const data = run('new DataView(new Uint8Array([9, 1, 2, 9]).buffer, 1, 2)');
  assert.equal(isPlainBytes(toBytes(data)), true);
  assert.deepEqual(toBytes(data), Uint8Array.of(1, 2));

  const words = run('new Uint16Array(2)');
  assert.equal(isPlainBytes(toBytes(words)), true);
  assert.equal(toBytes(words).buffer, words.buffer);
  assert.equal(toBytes(words).length, 4);
});

test('Bytes: toBytes returns null for anything but binary data', () => {
  const values = [
    undefined,
    null,
    0,
    1,
    NaN,
    10n,
    true,
    '',
    'text',
    Symbol('bytes'),
    () => new Uint8Array(1),
    ArrayBuffer,
    Uint8Array,
    [],
    [1, 2, 3],
    {},
    { length: 2, 0: 1, 1: 2 },
    { buffer: new ArrayBuffer(2), byteOffset: 0, byteLength: 2 },
    new String('text'),
    new Date(0),
    new Map(),
    new Blob(['text']),
    Object.create(null),
    Uint8Array.prototype,
    ArrayBuffer.prototype,
    SharedArrayBuffer.prototype,
    DataView.prototype,
  ];
  for (const value of values) assert.equal(toBytes(value), null);
  assert.equal(toBytes(), null);
});

test('Bytes: toBytes is not fooled by a forged type and never throws', () => {
  const fail = () => {
    throw new Error('Must not be observed');
  };
  const view = new Uint16Array(2);
  Object.defineProperty(view, 'buffer', { get: fail });
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const forged = [
    { [Symbol.toStringTag]: 'ArrayBuffer', byteLength: 2, length: 2 },
    { [Symbol.toStringTag]: 'SharedArrayBuffer', byteLength: 2 },
    { [Symbol.toStringTag]: 'ArrayBuffer', length: 2 ** 40 },
    { [Symbol.toStringTag]: 'Uint8Array', length: 2 },
    { [Symbol.toStringTag]: 'DataView', byteLength: 2 },
    {
      get [Symbol.toStringTag]() {
        return fail();
      },
    },
    Object.create(ArrayBuffer.prototype),
    Object.setPrototypeOf({ length: 2, 0: 1, 1: 2 }, Uint8Array.prototype),
    Object.setPrototypeOf({ byteLength: 2 }, DataView.prototype),
    new Proxy({}, { get: fail, getPrototypeOf: fail, has: fail }),
    new Proxy(new ArrayBuffer(2), {}),
    new Proxy(new Uint8Array(2), {}),
    revoked,
    view,
  ];
  for (const value of forged) assert.equal(toBytes(value), null);
});

test('Bytes: toBytes returns null for a detached buffer', () => {
  const buffer = new ArrayBuffer(8);
  const bytes = new Uint8Array(buffer);
  const words = new Uint16Array(buffer);
  const data = new DataView(buffer);
  detach(buffer);
  assert.equal(buffer.byteLength, 0);
  assert.equal(toBytes(buffer), null);
  assert.equal(toBytes(words), null);
  assert.equal(toBytes(data), null);
  assert.equal(toBytes(bytes), bytes);
  assert.equal(bytes.length, 0);
});

const FILENAME = require.resolve('../lib/bytes.js');
const DECODERS = [
  [Uint8Array, 'fromBase64'],
  [Uint8Array, 'fromHex'],
];
const ENCODERS = [
  [Uint8Array.prototype, 'toBase64'],
  [Uint8Array.prototype, 'toHex'],
];

// The codecs as they load on a platform without some of its own codecs
const loadCodecs = ({ hasBuffer, hasDecoders, hasEncoders }) => {
  const hidden = hasDecoders ? [] : DECODERS.slice();
  if (!hasEncoders) hidden.push(...ENCODERS);
  if (!hasBuffer) hidden.push([globalThis, 'Buffer']);
  const saved = [];
  for (const [owner, name] of hidden) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    if (descriptor === undefined) continue;
    saved.push([owner, name, descriptor]);
    delete owner[name];
  }
  const cached = require.cache[FILENAME];
  delete require.cache[FILENAME];
  try {
    return require(FILENAME);
  } finally {
    require.cache[FILENAME] = cached;
    for (const [owner, name, descriptor] of saved) {
      Object.defineProperty(owner, name, descriptor);
    }
  }
};

const PLATFORMS = [
  ['no native codec', {}],
  ['Buffer', { hasBuffer: true }],
];
if (typeof Uint8Array.fromBase64 === 'function') {
  PLATFORMS.push(
    ['Uint8Array methods', { hasDecoders: true, hasEncoders: true }],
    [
      'Buffer and Uint8Array methods',
      { hasBuffer: true, hasDecoders: true, hasEncoders: true },
    ],
    // A polyfill may add only the methods that a page uses
    ['only the decoders of Uint8Array', { hasDecoders: true }],
  );
}

const isOwnBytes = (bytes) =>
  isPlainBytes(bytes) &&
  bytes.byteOffset === 0 &&
  bytes.buffer.byteLength === bytes.length;

// Around the length where the native decoders take over, and far from it
const SIZES = [0, 1, 2, 3, 31, 32, 126, 127, 128, 129, 130, 190, 191, 192];
SIZES.push(193, 194, 195, 1000, 1001, 1002, 70000);

for (const [name, platform] of PLATFORMS) {
  const codecs = loadCodecs(platform);

  test(`Bytes: codecs with ${name} round trip`, () => {
    const random = createRandom(6);
    for (const size of SIZES) {
      const bytes = randomBytes(random, size);
      const source = Buffer.from(bytes);
      const hex = codecs.bytesToHex(bytes);
      const text = codecs.bytesToBase64url(bytes);
      assert.equal(hex === source.toString('hex'), true, `hex ${size}`);
      assert.equal(text === source.toString('base64url'), true, `${size}`);
      const fromHex = codecs.hexToBytes(hex);
      const fromText = codecs.base64urlToBytes(text);
      assert.equal(sameBytes(fromHex, bytes), true, `hex ${size}`);
      assert.equal(sameBytes(fromText, bytes), true, `base64url ${size}`);
      assert.equal(isOwnBytes(fromHex), true, `hex ${size}`);
      assert.equal(isOwnBytes(fromText), true, `base64url ${size}`);
    }
  });

  test(`Bytes: encoders with ${name} read any Uint8Array`, () => {
    const shared = new Uint8Array(new SharedArrayBuffer(3), 1);
    shared.set([251, 255]);
    const foreign = vm.runInNewContext('new Uint8Array([251, 255])');
    const part = Uint8Array.of(9, 251, 255, 9).subarray(1, 3);
    for (const bytes of [shared, foreign, part, Buffer.from([251, 255])]) {
      assert.equal(codecs.bytesToHex(bytes), 'fbff');
      assert.equal(codecs.bytesToBase64url(bytes), '-_8');
    }
    const detached = new Uint8Array(8);
    detach(detached.buffer);
    assert.equal(codecs.bytesToHex(detached), '');
    assert.equal(codecs.bytesToBase64url(detached), '');
    for (const value of NOT_BYTES) {
      const { bytesToHex: toHex, bytesToBase64url: toText } = codecs;
      const name = 'TypeError';
      const message = 'bytesToHex expects a Uint8Array';
      assert.throws(() => toHex(value), { name, message });
      const expected = 'bytesToBase64url expects a Uint8Array';
      assert.throws(() => toText(value), { name, message: expected });
    }
  });

  test(`Bytes: decoders with ${name} refuse other texts of any length`, () => {
    const wrong = ['=', '==', '+', '/', ' ', '\n', '.', '\u0000', '\u0130'];
    wrong.push('\u0141', '\uff21', '\ud83d\ude00', '%3D', 'AA==', '\u00e9');
    const isRefused = (decode, text, part, at) => {
      const { length } = text;
      const inserted = `${text.slice(0, at)}${part}${text.slice(at)}`;
      const written = inserted.slice(0, at + part.length);
      const replaced = `${written}${text.slice(at + part.length)}`;
      const isShort = at + part.length > length;
      if (!isShort && decode(replaced) !== null) return false;
      return decode(inserted) === null;
    };
    for (const length of [4, 40, 256, 258, 260, 400, 4000]) {
      const text = 'Qk'.repeat(length / 2);
      const hex = 'a5'.repeat(length / 2);
      for (const part of wrong) {
        for (const at of [0, 1, length / 2, length - 1, length]) {
          const where = JSON.stringify({ part, at, length });
          const { base64urlToBytes: fromText, hexToBytes: fromHex } = codecs;
          assert.equal(isRefused(fromText, text, part, at), true, where);
          assert.equal(isRefused(fromHex, hex, part, at), true, where);
        }
      }
      assert.equal(codecs.hexToBytes(hex.toUpperCase()), null);
      assert.equal(codecs.hexToBytes(`${hex}A5`), null);
      assert.equal(codecs.hexToBytes(`${hex}a`), null);
      const whole = 'A'.repeat(length - (length % 4));
      assert.equal(codecs.base64urlToBytes(`${whole}A`), null);
      assert.equal(codecs.base64urlToBytes(`${whole}AB`), null);
      assert.equal(codecs.base64urlToBytes(`${whole}AAB`), null);
      assert.notEqual(codecs.base64urlToBytes(`${whole}AQ`), null);
      assert.notEqual(codecs.base64urlToBytes(`${whole}AAE`), null);
    }
    for (const value of NOT_TEXT) {
      assert.equal(codecs.base64urlToBytes(value), null);
      assert.equal(codecs.hexToBytes(value), null);
    }
  });
}

test('Bytes: toBytes refuses a buffer that names itself otherwise', () => {
  for (const value of ['Other', 'SharedArrayBuffer', 'DataView', 1]) {
    const buffer = new ArrayBuffer(2);
    Object.defineProperty(buffer, Symbol.toStringTag, { value });
    assert.equal(toBytes(buffer), null);
  }
});
