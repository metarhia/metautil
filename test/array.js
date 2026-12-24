'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const metatests = require('metatests');
const metautil = require('..');

metatests.case(
  'Array',
  { metautil },
  {
    'metautil.sample': [
      [[1, 2, 3], (result) => [1, 2, 3].includes(result)],
      [['a', 'b', 'c'], (result) => ['a', 'b', 'c'].includes(result)],
    ],
    'metautil.shuffle': [
      [[1, 2, 3], (result) => JSON.stringify(result.sort()) === '[1,2,3]'],
      [['a', 'b'], (result) => JSON.stringify(result.sort()) === '["a","b"]'],
      [[1, 'a', 3], (result) => JSON.stringify(result.sort()) === '[1,3,"a"]'],
      [[], (result) => JSON.stringify(result.sort()) === '[]'],
      [
        [1, 2, 3],
        Math.random,
        (result) => JSON.stringify(result.sort()) === '[1,2,3]',
      ],
      [
        ['a', 'b'],
        Math.random,
        (result) => JSON.stringify(result.sort()) === '["a","b"]',
      ],
      [
        [1, 'a', 3],
        Math.random,
        (result) => JSON.stringify(result.sort()) === '[1,3,"a"]',
      ],
      [[], Math.random, (result) => JSON.stringify(result.sort()) === '[]'],

      [
        [1, 2, 3],
        metautil.cryptoRandom,
        (result) => JSON.stringify(result.sort()) === '[1,2,3]',
      ],
      [
        ['a', 'b'],
        metautil.cryptoRandom,
        (result) => JSON.stringify(result.sort()) === '["a","b"]',
      ],
      [
        [1, 'a', 3],
        metautil.cryptoRandom,
        (result) => JSON.stringify(result.sort()) === '[1,3,"a"]',
      ],
      [
        [],
        metautil.cryptoRandom,
        (result) => JSON.stringify(result.sort()) === '[]',
      ],
    ],
    'metautil.projection': [
      [{ a: 1, b: 2, c: 3, d: 4, e: 5 }, ['a', 'b', 'c'], { a: 1, b: 2, c: 3 }],
      [{ a: 1, b: 2, c: 3, d: 4, e: 5 }, ['a', 'f'], { a: 1 }],
      [{ a: 1, b: 2, c: 3, d: 4, e: 5 }, ['f'], {}],
      [{ a: 1, b: 2, c: 3, d: 4, e: 5 }, [], {}],
      [{}, ['a', 'b', 'c'], {}],
      [{}, [], {}],
    ],
  },
);

const { partitionPoint } = metautil;

test('Array: partitionPoint of an empty list is 0', () => {
  let calls = 0;
  const isBefore = () => {
    calls++;
    return true;
  };
  assert.equal(partitionPoint([], isBefore), 0);
  assert.equal(partitionPoint(new Uint8Array(0), isBefore), 0);
  assert.equal(calls, 0);
});

test('Array: partitionPoint when all or no items are before', () => {
  const list = [1, 2, 3, 4, 5];
  assert.equal(
    partitionPoint(list, () => true),
    5,
  );
  assert.equal(
    partitionPoint(list, () => false),
    0,
  );
  assert.equal(
    partitionPoint([7], () => true),
    1,
  );
  assert.equal(
    partitionPoint([7], () => false),
    0,
  );
});

test('Array: partitionPoint finds every boundary like a linear scan', () => {
  for (let size = 1; size <= 9; size++) {
    const list = Array.from({ length: size }, (_, i) => i * 2);
    for (let boundary = 0; boundary <= size; boundary++) {
      const isBefore = (item) => item < boundary * 2;
      const expected = list.filter(isBefore).length;
      assert.equal(expected, boundary);
      assert.equal(partitionPoint(list, isBefore), expected);
      const between = (item) => item < boundary * 2 - 1;
      assert.equal(partitionPoint(list, between), list.filter(between).length);
    }
  }
});

test('Array: partitionPoint passes only the item to the predicate', () => {
  const seen = [];
  const list = ['a', 'b', 'c'];
  partitionPoint(list, (...args) => {
    seen.push(args);
    return args[0] < 'c';
  });
  assert.ok(seen.length > 0);
  for (const args of seen) {
    assert.equal(args.length, 1);
    assert.ok(list.includes(args[0]));
  }
});

test('Array: partitionPoint calls the predicate O(log n) times', () => {
  const size = 1_000_000;
  const list = new Uint32Array(size);
  for (let i = 0; i < size; i++) list[i] = i;
  const targets = [0, 1, 499_999, 500_000, 999_999, size];
  for (const target of targets) {
    let calls = 0;
    const index = partitionPoint(list, (item) => {
      calls++;
      return item < target;
    });
    assert.equal(index, target);
    assert.ok(calls <= 20, `${calls} calls for ${target}`);
  }
});

test('Array: partitionPoint works on typed arrays and array-likes', () => {
  const floats = new Float64Array([-2.5, -1, 0, 0.5, 3]);
  assert.equal(
    partitionPoint(floats, (item) => item < 0),
    2,
  );
  const bytes = Buffer.from([1, 2, 2, 9]);
  assert.equal(
    partitionPoint(bytes, (byte) => byte <= 2),
    3,
  );
  const arrayLike = { length: 3, 0: 'a', 1: 'c', 2: 'e' };
  assert.equal(
    partitionPoint(arrayLike, (item) => item < 'd'),
    2,
  );
  assert.equal(
    partitionPoint('abcxyz', (char) => char < 'm'),
    3,
  );
});

test('Array: partitionPoint gives lower and upper bounds of duplicates', () => {
  const list = [1, 3, 3, 3, 7, 7];
  const lower = (value) => partitionPoint(list, (item) => item < value);
  const upper = (value) => partitionPoint(list, (item) => item <= value);
  assert.deepEqual([lower(3), upper(3)], [1, 4]);
  assert.deepEqual([lower(7), upper(7)], [4, 6]);
  assert.deepEqual([lower(1), upper(1)], [0, 1]);
  assert.deepEqual([lower(5), upper(5)], [4, 4]);
  assert.deepEqual([lower(0), upper(0)], [0, 0]);
  assert.deepEqual([lower(9), upper(9)], [6, 6]);
});

test('Array: partitionPoint keeps a list sorted on insert', () => {
  const list = [];
  const values = [5, 1, 3, 3, 9, 0, 7, 3];
  for (const value of values) {
    list.splice(
      partitionPoint(list, (item) => item <= value),
      0,
      value,
    );
  }
  assert.deepEqual(
    list,
    [...values].sort((a, b) => a - b),
  );
});

test('Array: partitionPoint searches by a field of sorted records', () => {
  const records = [{ id: 'a' }, { id: 'c' }, { id: 'd' }];
  const indexOf = (id) => {
    const index = partitionPoint(records, (record) => record.id < id);
    return index < records.length && records[index].id === id ? index : -1;
  };
  assert.equal(indexOf('c'), 1);
  assert.equal(indexOf('b'), -1);
  assert.equal(indexOf('e'), -1);
});

test('Array: partitionPoint accepts truthy and falsy predicate results', () => {
  const list = ['x', 'y', '', '', ''];
  assert.equal(
    partitionPoint(list, (item) => item),
    2,
  );
  const numbers = [3, 2, 1, 0, 0];
  assert.equal(
    partitionPoint(numbers, (item) => item),
    3,
  );
  const objects = [{}, {}, null, undefined];
  assert.equal(
    partitionPoint(objects, (item) => item),
    2,
  );
});

test('Array: partitionPoint maps an inverted lowerBound predicate', () => {
  const lowerBound = (list, check) =>
    partitionPoint(list, (item) => !check(item));
  const times = [10, 20, 30, 40];
  assert.equal(
    lowerBound(times, (time) => time >= 25),
    2,
  );
  assert.equal(
    lowerBound(times, (time) => time >= 50),
    4,
  );
  assert.equal(
    lowerBound(times, (time) => time >= 0),
    0,
  );
});

test('Array: partitionPoint does not modify the list', () => {
  const list = Object.freeze([1, 2, 3]);
  assert.equal(
    partitionPoint(list, (item) => item < 2),
    1,
  );
  assert.deepEqual(list, [1, 2, 3]);
});

const { chunksOf } = metautil;

test('Array: chunksOf splits an exact multiple into equal parts', () => {
  assert.deepEqual(chunksOf([1, 2, 3, 4, 5, 6], 2), [
    [1, 2],
    [3, 4],
    [5, 6],
  ]);
  assert.deepEqual(chunksOf([1, 2, 3, 4, 5, 6], 3), [
    [1, 2, 3],
    [4, 5, 6],
  ]);
  assert.deepEqual(chunksOf([1, 2, 3], 3), [[1, 2, 3]]);
});

test('Array: chunksOf leaves the remainder in a shorter last part', () => {
  assert.deepEqual(chunksOf([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunksOf([1, 2, 3, 4, 5], 4), [[1, 2, 3, 4], [5]]);
});

test('Array: chunksOf with a size above the length gives one part', () => {
  assert.deepEqual(chunksOf([1, 2, 3], 4), [[1, 2, 3]]);
  assert.deepEqual(chunksOf(['a'], Number.MAX_SAFE_INTEGER), [['a']]);
});

test('Array: chunksOf with size 1 wraps every item', () => {
  assert.deepEqual(chunksOf(['a', 'b', 'c'], 1), [['a'], ['b'], ['c']]);
});

test('Array: chunksOf of an empty array is empty', () => {
  assert.deepEqual(chunksOf([], 1), []);
  assert.deepEqual(chunksOf([], 3), []);
});

test('Array: chunksOf never returns an empty part', () => {
  for (let length = 0; length <= 12; length++) {
    const list = Array.from({ length }, (_, i) => i);
    for (let size = 1; size <= 14; size++) {
      const chunks = chunksOf(list, size);
      assert.equal(chunks.length, Math.ceil(length / size));
      for (let i = 0; i < chunks.length; i++) {
        const expected = i < chunks.length - 1 ? size : length - i * size;
        assert.equal(chunks[i].length, expected);
        assert.ok(chunks[i].length > 0);
      }
      assert.deepEqual(chunks.flat(), list);
    }
  }
});

test('Array: chunksOf does not change the input and copies the parts', () => {
  const first = { id: 1 };
  const list = Object.freeze([first, { id: 2 }, { id: 3 }]);
  const chunks = chunksOf(list, 5);
  assert.deepEqual(list, [{ id: 1 }, { id: 2 }, { id: 3 }]);
  assert.notEqual(chunks[0], list);
  assert.equal(chunks[0][0], first);
  const source = [1, 2, 3];
  const [head, tail] = chunksOf(source, 2);
  head.push(9);
  tail.length = 0;
  assert.deepEqual(source, [1, 2, 3]);
});

test('Array: chunksOf keeps holes and undefined items in place', () => {
  // eslint-disable-next-line no-sparse-arrays
  const chunks = chunksOf([undefined, , null, 0], 3);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 3);
  assert.deepEqual(chunks[1], [0]);
  assert.equal(chunks[0][2], null);
});

test('Array: chunksOf rejects an invalid size', () => {
  const sizes = [0, -1, 1.5, NaN, Infinity, -Infinity, '2', 2n, null, {}];
  sizes.push(undefined, Number.MAX_SAFE_INTEGER + 1, [2], true);
  for (const size of sizes) {
    assert.throws(() => chunksOf([1, 2, 3], size), {
      name: 'TypeError',
      message: 'Chunk size must be a positive safe integer',
    });
    assert.throws(() => chunksOf([], size), TypeError);
  }
});

test('Array: chunksOf rejects lists that are not arrays', () => {
  const lists = [new Uint8Array(4), Buffer.alloc(4), 'abcd', new Set([1])];
  lists.push({ length: 2, 0: 'a', 1: 'b' }, [1, 2].values(), null, undefined);
  for (const list of lists) {
    assert.throws(() => chunksOf(list, 2), {
      name: 'TypeError',
      message: 'List must be an array',
    });
  }
});
