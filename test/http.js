'use strict';

const test = require('node:test');
const assert = require('node:assert');

const metatests = require('metatests');
const metautil = require('..');

metatests.case(
  'HTTP parsers',
  { metautil },
  {
    'metautil.parseHost': [
      ['', 'no-host-name-in-http-headers'],
      ['domain.com', 'domain.com'],
      ['localhost', 'localhost'],
      ['domain.com:8080', 'domain.com'],
      ['localhost:8080', 'localhost'],
      ['[::1]:8080', '::1'],
      ['[2001:db8::1]', '2001:db8::1'],
      ['[2001:db8::1]:443', '2001:db8::1'],
    ],
    'metautil.parseParams': [
      ['a=1&b=2', { a: '1', b: '2' }],
      ['a=1b=2', { a: '1b=2' }],
      ['a=1', { a: '1' }],
      ['a=1&', { a: '1' }],
      ['a=', { a: '' }],
      ['a', { a: '' }],
    ],
    'metautil.parseCookies': [
      ['a=1;b=2', { a: '1', b: '2' }],
      ['a=1 ;b= 2', { a: '1', b: '2' }],
      ['a=1; b = 2 ', { a: '1', b: '2' }],
      ['a=1', { a: '1' }],
    ],
    'metautil.parseRange': [
      ['bytes=1000-2000', { start: 1000, end: 2000 }],
      ['bytes=0-0', { start: 0, end: 0 }],
      ['bytes=1000-', { start: 1000 }],
      ['bytes=-1000', { tail: 1000 }],
      ['bytes=1000 2000', {}],
      ['bytes=10002000', {}],
      ['bytes1000-2000', {}],
      ['1000-2000', {}],
      ['bytes', {}],
      ['=-', {}],
      ['bytes=-', {}],
      ['BYTES=0-5', { start: 0, end: 5 }],
      ['bytes=5-2', { start: 5, end: 2 }],
      ['bytes=abc-5', {}],
      ['bytes=5-abc', {}],
      ['bytes=5x-9', {}],
      ['bytes=1.5-9', {}],
      ['bytes=0x1-9', {}],
      ['bytes=--5', {}],
      ['bytes=1-2-3', {}],
      ['bytes=0-1,5-6', {}],
      ['bytes= 0-5', {}],
      ['bytes=0 - 5', {}],
      ['bytes =0-5', {}],
      ['items=0-5', {}],
      ['xbytes=0-5', {}],
      ['a=bytes=0-5', {}],
      ['', {}],
    ],
  },
);

test('HTTP: parseCookies retains embedded equals', () => {
  assert.deepStrictEqual(metautil.parseCookies('session=a=b==; flag=1'), {
    session: 'a=b==',
    flag: '1',
  });
});

const { parseRange, resolveRange } = metautil;

test('HTTP: parseRange returns no bounds for a missing header', () => {
  assert.deepStrictEqual(parseRange(), {});
  assert.deepStrictEqual(parseRange(null), {});
});

test('HTTP: resolveRange returns inclusive positions', () => {
  const cases = [
    [{ start: 0, end: 99 }, 1000, { start: 0, end: 99 }],
    [{ start: 0, end: 0 }, 1000, { start: 0, end: 0 }],
    [{ start: 999, end: 999 }, 1000, { start: 999, end: 999 }],
    [{ start: 500, end: 500 }, 1000, { start: 500, end: 500 }],
    [{ start: 0, end: 999 }, 1000, { start: 0, end: 999 }],
    [{ start: 0 }, 1000, { start: 0, end: 999 }],
    [{ start: 900 }, 1000, { start: 900, end: 999 }],
    [{ start: 999 }, 1000, { start: 999, end: 999 }],
    [{ start: 0 }, 1, { start: 0, end: 0 }],
  ];
  for (const [range, size, expected] of cases) {
    assert.deepStrictEqual(resolveRange(range, size), expected);
  }
});

test('HTTP: resolveRange clamps the end to the last byte', () => {
  const last = { start: 10, end: 999 };
  assert.deepStrictEqual(resolveRange({ start: 10, end: 1000 }, 1000), last);
  assert.deepStrictEqual(resolveRange({ start: 10, end: 5000 }, 1000), last);
  const max = Number.MAX_SAFE_INTEGER;
  for (const end of [max, max + 1, 2 ** 63, Infinity]) {
    assert.deepStrictEqual(resolveRange({ start: 10, end }, 1000), last);
  }
});

test('HTTP: resolveRange takes the last bytes for a tail', () => {
  const cases = [
    [{ tail: 100 }, 1000, { start: 900, end: 999 }],
    [{ tail: 1 }, 1000, { start: 999, end: 999 }],
    [{ tail: 1000 }, 1000, { start: 0, end: 999 }],
    [{ tail: 5000 }, 1000, { start: 0, end: 999 }],
    [{ tail: Number.MAX_SAFE_INTEGER }, 1, { start: 0, end: 0 }],
    [{ tail: 2 ** 63 }, 1000, { start: 0, end: 999 }],
    [{ tail: Infinity }, 1000, { start: 0, end: 999 }],
  ];
  for (const [range, size, expected] of cases) {
    assert.deepStrictEqual(resolveRange(range, size), expected);
  }
});

test('HTTP: resolveRange is null when no byte is selected', () => {
  const cases = [
    [{ start: 1000 }, 1000],
    [{ start: 1000, end: 1001 }, 1000],
    [{ start: 5000, end: 6000 }, 1000],
    [{ start: 10, end: 9 }, 1000],
    [{ start: 1, end: 0 }, 1000],
    [{ start: 2 ** 63, end: Infinity }, 1000],
    [{ start: Infinity }, 1000],
    [{ tail: 0 }, 1000],
    [{ tail: Infinity }, 0],
    [{ start: 0 }, 0],
    [{ start: 0, end: 0 }, 0],
    [{ tail: 1 }, 0],
  ];
  for (const [range, size] of cases) {
    assert.strictEqual(resolveRange(range, size), null);
  }
});

test('HTTP: resolveRange is null for a range without bounds', () => {
  assert.strictEqual(resolveRange({}, 1000), null);
  assert.strictEqual(resolveRange({ end: 10 }, 1000), null);
  assert.strictEqual(resolveRange({ start: undefined }, 1000), null);
  assert.strictEqual(resolveRange(Object.create(null), 1000), null);
});

test('HTTP: resolveRange is null for malformed bounds', () => {
  const junk = [-1, 1.5, NaN, -Infinity, '1', 1n, null, true, {}];
  for (const value of junk) {
    assert.strictEqual(resolveRange({ start: value }, 1000), null);
    assert.strictEqual(resolveRange({ start: 0, end: value }, 1000), null);
    assert.strictEqual(resolveRange({ tail: value }, 1000), null);
    assert.strictEqual(resolveRange({ start: 0, end: 9 }, value), null);
  }
  for (const size of [Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.strictEqual(resolveRange({ start: 0, end: 9 }, size), null);
  }
  assert.strictEqual(resolveRange({ start: 0, end: 9 }), null);
  assert.strictEqual(resolveRange({ start: 0, end: 9 }, -0), null);
});

test('HTTP: resolveRange refuses a tail mixed with other bounds', () => {
  assert.strictEqual(resolveRange({ start: 0, tail: 10 }, 1000), null);
  assert.strictEqual(resolveRange({ end: 5, tail: 10 }, 1000), null);
  assert.strictEqual(resolveRange({ start: 0, end: 5, tail: 10 }, 1000), null);
});

test('HTTP: resolveRange is null for a value that is not a range', () => {
  const values = [undefined, null, 0, 1, '', 'bytes=0-1', true, Symbol('s')];
  for (const value of values) {
    assert.strictEqual(resolveRange(value, 1000), null);
  }
  assert.strictEqual(resolveRange(), null);
  assert.deepStrictEqual(resolveRange([], 1000), null);
});

test('HTTP: resolveRange returns a new object and keeps the range', () => {
  const range = Object.freeze({ start: 5, end: 2000 });
  const part = resolveRange(range, 1000);
  assert.notStrictEqual(part, range);
  assert.deepStrictEqual(Object.keys(part), ['start', 'end']);
  assert.deepStrictEqual(range, { start: 5, end: 2000 });
});

test('HTTP: resolveRange works for sizes beyond 32 bits', () => {
  const size = 2 ** 40;
  assert.deepStrictEqual(resolveRange({ start: 2 ** 33 }, size), {
    start: 2 ** 33,
    end: size - 1,
  });
  assert.deepStrictEqual(resolveRange({ tail: 2 ** 32 }, size), {
    start: size - 2 ** 32,
    end: size - 1,
  });
  const max = Number.MAX_SAFE_INTEGER;
  assert.deepStrictEqual(resolveRange({ start: max - 1 }, max), {
    start: max - 1,
    end: max - 1,
  });
});

test('HTTP: resolveRange applies the result of parseRange', () => {
  const huge = '9'.repeat(400);
  const cases = [
    // The AWS SDK for Java 1.x asks for the rest of an object like this
    ['bytes=100-9223372036854775806', 1000, { start: 100, end: 999 }],
    [`bytes=100-${huge}`, 1000, { start: 100, end: 999 }],
    [`bytes=-${huge}`, 1000, { start: 0, end: 999 }],
    [`bytes=${huge}-`, 1000, null],
    ['bytes=0-99', 1000, { start: 0, end: 99 }],
    ['bytes=0-0', 1000, { start: 0, end: 0 }],
    ['bytes=900-', 1000, { start: 900, end: 999 }],
    ['bytes=-100', 1000, { start: 900, end: 999 }],
    ['bytes=-5000', 1000, { start: 0, end: 999 }],
    ['bytes=500-5000', 1000, { start: 500, end: 999 }],
    ['bytes=1000-', 1000, null],
    ['bytes=1000-2000', 1000, null],
    ['bytes=9-1', 1000, null],
    ['bytes=-0', 1000, null],
    ['bytes=0-', 0, null],
    ['', 1000, null],
    ['bytes', 1000, null],
    [undefined, 1000, null],
  ];
  for (const [header, size, expected] of cases) {
    const part = resolveRange(parseRange(header), size);
    assert.deepStrictEqual(part, expected, String(header));
  }
});

// The helper of a static file server that the function replaces
test('HTTP: resolveRange selects the same bytes as a clamping helper', () => {
  const reference = ({ start, end, tail }, size) => {
    const last = size - 1;
    const isTail = tail !== undefined;
    const from = isTail ? Math.max(0, size - tail) : start;
    const to = isTail ? last : Math.min(end ?? last, last);
    return from > to ? null : { start: from, end: to };
  };
  let seed = 7;
  const random = (max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * max);
  };
  for (let i = 0; i < 2000; i++) {
    const size = random(50);
    const kind = random(3);
    const start = random(60);
    let range = { start };
    if (kind === 1) range = { start, end: random(60) };
    if (kind === 2) range = { tail: 1 + random(60) };
    const expected = reference(range, size);
    const note = `${JSON.stringify(range)} of ${size}`;
    assert.deepStrictEqual(resolveRange(range, size), expected, note);
  }
});
