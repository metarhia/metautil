'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { trimOldest, remember } = require('..');

const CAPACITY_ERROR = {
  name: 'TypeError',
  message: 'Capacity must be a non-negative safe integer or Infinity',
};

const COLLECTION_ERROR = {
  name: 'TypeError',
  message: 'Collection must be a Map or a Set',
};

const INVALID_CAPACITIES = [NaN, -1, -Infinity, 1.5, '2', 2n, null, {}, [3]];
INVALID_CAPACITIES.push(undefined, true, Number.MAX_SAFE_INTEGER + 1);

const mapOf = (...keys) => new Map(keys.map((key) => [key, key.toUpperCase()]));

test('Bounded: trimOldest evicts a Map in insertion order', () => {
  const map = mapOf('a', 'b', 'c', 'd', 'e');
  assert.equal(trimOldest(map, 3), undefined);
  assert.deepEqual(
    [...map],
    [
      ['c', 'C'],
      ['d', 'D'],
      ['e', 'E'],
    ],
  );
  trimOldest(map, 1);
  assert.deepEqual([...map.keys()], ['e']);
});

test('Bounded: trimOldest evicts a Set in insertion order', () => {
  const set = new Set([5, 1, 4, 2, 3]);
  trimOldest(set, 2);
  assert.deepEqual([...set], [2, 3]);
});

test('Bounded: trimOldest removes nothing at or under capacity', () => {
  const map = mapOf('a', 'b', 'c');
  trimOldest(map, 3);
  trimOldest(map, 4);
  trimOldest(map, Number.MAX_SAFE_INTEGER);
  assert.deepEqual([...map.keys()], ['a', 'b', 'c']);
  const set = new Set(['a', 'b']);
  trimOldest(set, 2);
  assert.deepEqual([...set], ['a', 'b']);
  const empty = new Map();
  trimOldest(empty, 0);
  assert.equal(empty.size, 0);
});

test('Bounded: trimOldest with capacity 0 empties the collection', () => {
  const map = mapOf('a', 'b');
  trimOldest(map, 0);
  assert.equal(map.size, 0);
  const set = new Set([1, 2, 3]);
  trimOldest(set, -0);
  assert.equal(set.size, 0);
});

test('Bounded: trimOldest with Infinity keeps everything', () => {
  const set = new Set();
  for (let i = 0; i < 1000; i++) {
    set.add(i);
    trimOldest(set, Infinity);
  }
  assert.equal(set.size, 1000);
});

test('Bounded: trimOldest evicts undefined and other unusual keys', () => {
  const key = {};
  const map = new Map([
    [undefined, 1],
    [NaN, 2],
    [key, 3],
    [null, 4],
  ]);
  trimOldest(map, 2);
  assert.deepEqual([...map.keys()], [key, null]);
  const set = new Set([undefined, 0, '']);
  trimOldest(set, 1);
  assert.deepEqual([...set], ['']);
});

test('Bounded: FIFO insert keeps the latest entries', () => {
  const map = new Map();
  for (let i = 0; i < 10; i++) {
    map.set(`k${i}`, i);
    trimOldest(map, 4);
    assert.ok(map.size <= 4);
  }
  assert.deepEqual([...map.keys()], ['k6', 'k7', 'k8', 'k9']);
  // Map.set of an existing key does not refresh its position
  map.set('k6', 60);
  map.set('k10', 10);
  trimOldest(map, 4);
  assert.deepEqual([...map.keys()], ['k7', 'k8', 'k9', 'k10']);
});

test('Bounded: a bounded Set forgets the oldest value', () => {
  const retired = new Set();
  for (let i = 0; i <= 256; i++) {
    retired.add(`g${i}`);
    trimOldest(retired, 256);
  }
  assert.equal(retired.size, 256);
  assert.equal(retired.has('g0'), false);
  assert.equal(retired.has('g1'), true);
  assert.equal(retired.has('g256'), true);
});

test('Bounded: re-adding a value to a Set does not refresh it', () => {
  const set = new Set(['a', 'b', 'c']);
  set.add('a');
  trimOldest(set, 3);
  assert.deepEqual([...set], ['a', 'b', 'c']);
  set.add('d');
  trimOldest(set, 3);
  assert.deepEqual([...set], ['b', 'c', 'd']);
  // A refresh is an explicit delete before the add
  set.delete('b');
  set.add('b');
  set.add('e');
  trimOldest(set, 3);
  assert.deepEqual([...set], ['d', 'b', 'e']);
});

test('Bounded: remember stores the newest entry and returns the value', () => {
  const map = new Map();
  const value = { id: 1 };
  assert.equal(remember(map, 'a', value, 2), value);
  assert.equal(remember(map, 'b', undefined, 2), undefined);
  assert.equal(remember(map, 'c', 0, 2), 0);
  assert.deepEqual(
    [...map],
    [
      ['b', undefined],
      ['c', 0],
    ],
  );
});

test('Bounded: remember moves an existing key to the newest place', () => {
  const map = mapOf('a', 'b', 'c');
  assert.equal(remember(map, 'a', 'A2', 3), 'A2');
  assert.deepEqual(
    [...map],
    [
      ['b', 'B'],
      ['c', 'C'],
      ['a', 'A2'],
    ],
  );
  remember(map, 'd', 'D', 3);
  assert.deepEqual([...map.keys()], ['c', 'a', 'd']);
});

test('Bounded: remember on a hit gives LRU eviction', () => {
  const cache = new Map();
  const read = (key) => {
    const value = cache.get(key);
    if (value !== undefined) remember(cache, key, value, 3);
    return value;
  };
  remember(cache, 'a', 1, 3);
  remember(cache, 'b', 2, 3);
  remember(cache, 'c', 3, 3);
  assert.equal(read('a'), 1);
  assert.equal(read('x'), undefined);
  remember(cache, 'd', 4, 3);
  assert.deepEqual([...cache.keys()], ['c', 'a', 'd']);
  assert.equal(read('b'), undefined);
});

test('Bounded: remember evicts everything above a lowered capacity', () => {
  const map = mapOf('a', 'b', 'c', 'd', 'e');
  remember(map, 'f', 'F', 2);
  assert.deepEqual([...map.keys()], ['e', 'f']);
});

test('Bounded: remember with capacity 0 keeps nothing', () => {
  const map = mapOf('a', 'b');
  assert.equal(remember(map, 'c', 'C', 0), 'C');
  assert.equal(map.size, 0);
  assert.equal(remember(map, 'c', 'C', 0), 'C');
  assert.equal(map.size, 0);
});

test('Bounded: remember with Infinity never evicts', () => {
  const map = new Map();
  for (let i = 0; i < 1000; i++) remember(map, i, i, Infinity);
  remember(map, 0, 'again', Infinity);
  assert.equal(map.size, 1000);
  assert.equal([...map.keys()].at(-1), 0);
});

test('Bounded: invalid capacity throws and leaves a Map untouched', () => {
  for (const capacity of INVALID_CAPACITIES) {
    const map = mapOf('a', 'b', 'c');
    assert.throws(() => trimOldest(map, capacity), CAPACITY_ERROR);
    assert.throws(() => remember(map, 'a', 'A2', capacity), CAPACITY_ERROR);
    assert.throws(() => remember(map, 'd', 'D', capacity), CAPACITY_ERROR);
    assert.deepEqual(
      [...map],
      [
        ['a', 'A'],
        ['b', 'B'],
        ['c', 'C'],
      ],
    );
  }
});

test('Bounded: invalid capacity throws and leaves a Set untouched', () => {
  for (const capacity of INVALID_CAPACITIES) {
    const set = new Set(['a', 'b', 'c']);
    assert.throws(() => trimOldest(set, capacity), CAPACITY_ERROR);
    assert.deepEqual([...set], ['a', 'b', 'c']);
  }
});

test('Bounded: a collection without a size is rejected', () => {
  const collections = [[1, 2, 3], {}, new WeakMap(), 'abc', null, undefined];
  for (const collection of collections) {
    assert.throws(() => trimOldest(collection, 1), COLLECTION_ERROR);
    assert.throws(() => remember(collection, 'a', 1, 1), COLLECTION_ERROR);
  }
  const list = [1, 2, 3];
  assert.throws(() => trimOldest(list, 1), COLLECTION_ERROR);
  assert.deepEqual(list, [1, 2, 3]);
});

test('Bounded: a Map subclass is trimmed through its own delete', () => {
  class Registry extends Map {
    deleted = [];

    delete(key) {
      this.deleted.push(key);
      return super.delete(key);
    }
  }
  const registry = new Registry([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  trimOldest(registry, 1);
  assert.deepEqual(registry.deleted, ['a', 'b']);
  assert.deepEqual([...registry.keys()], ['c']);
  assert.equal(remember(registry, 'd', 4, 1), 4);
  assert.deepEqual([...registry], [['d', 4]]);
  assert.deepEqual(registry.deleted, ['a', 'b', 'd', 'c']);
});

test('Bounded: a collection that refuses to delete does not hang', () => {
  class Pinned extends Set {
    delete(value) {
      return !this.has(value);
    }
  }
  const pinned = new Pinned([1, 2, 3]);
  trimOldest(pinned, 1);
  assert.equal(pinned.size, 3);
});

test('Bounded: collections of another realm are supported', () => {
  const map = vm.runInNewContext('new Map([["a", 1], ["b", 2], ["c", 3]])');
  assert.equal(map instanceof Map, false);
  trimOldest(map, 2);
  assert.deepEqual([...map.keys()], ['b', 'c']);
  assert.equal(remember(map, 'b', 4, 2), 4);
  assert.deepEqual([...map.keys()], ['c', 'b']);
  const set = vm.runInNewContext('new Set([1, 2, 3])');
  trimOldest(set, 1);
  assert.deepEqual([...set], [3]);
});

test('Bounded: trimOldest evicts many entries in linear time', () => {
  const set = new Set();
  for (let i = 0; i < 200_000; i++) set.add(i);
  trimOldest(set, 10);
  assert.deepEqual([...set].slice(0, 2), [199_990, 199_991]);
  assert.equal(set.size, 10);
});

test('Bounded: trimOldest reports evicted Map entries, oldest first', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 3],
    ['d', 4],
  ]);
  const evicted = [];
  const result = trimOldest(map, 2, (...args) => evicted.push(args));
  assert.equal(result, undefined);
  assert.deepEqual(evicted, [
    ['a', 1],
    ['b', 2],
  ]);
  assert.deepEqual([...map.keys()], ['c', 'd']);
});

test('Bounded: trimOldest reports a Set value as key and value', () => {
  const set = new Set(['a', 'b', 'c']);
  const evicted = [];
  trimOldest(set, 1, (...args) => evicted.push(args));
  assert.deepEqual(evicted, [
    ['a', 'a'],
    ['b', 'b'],
  ]);
  assert.deepEqual([...set], ['c']);
});

test('Bounded: the callback is not called when nothing is evicted', () => {
  const map = new Map([['a', 1]]);
  const onEvict = () => assert.fail('nothing to evict');
  trimOldest(map, 1, onEvict);
  trimOldest(map, Infinity, onEvict);
  trimOldest(new Set(), 0, onEvict);
  assert.equal(remember(map, 'b', 2, 2, onEvict), 2);
  assert.equal(map.size, 2);
});

test('Bounded: the callback gets an entry that is already removed', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  const seen = [];
  trimOldest(map, 1, (key) => seen.push([key, map.has(key), map.size]));
  assert.deepEqual(seen, [
    ['a', false, 2],
    ['b', false, 1],
  ]);
});

test('Bounded: remember reports evicted entries and returns the value', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
  ]);
  const evicted = [];
  const onEvict = (key, value) => evicted.push([key, value]);
  assert.equal(remember(map, 'c', 3, 2, onEvict), 3);
  assert.deepEqual(evicted, [['a', 1]]);
  assert.equal(remember(map, 'd', 4, 1, onEvict), 4);
  assert.deepEqual(evicted, [
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  assert.deepEqual([...map], [['d', 4]]);
});

test('Bounded: a value replaced under its own key is not evicted', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
  ]);
  const onEvict = () => assert.fail('a refresh is not an eviction');
  assert.equal(remember(map, 'a', 1, 2, onEvict), 1);
  assert.equal(remember(map, 'b', 20, 2, onEvict), 20);
  assert.deepEqual(
    [...map],
    [
      ['a', 1],
      ['b', 20],
    ],
  );
});

test('Bounded: remember with capacity 0 evicts the new entry too', () => {
  const map = new Map([['a', 1]]);
  const evicted = [];
  remember(map, 'b', 2, 0, (key, value) => evicted.push([key, value]));
  assert.deepEqual(evicted, [
    ['a', 1],
    ['b', 2],
  ]);
  assert.equal(map.size, 0);
});

// A router drops its oldest finished route through its own delete, which
// removes the id from the same Set again and releases the port
test('Bounded: the callback may delete the same entry again', () => {
  const routes = new Map([
    [1, 'x'],
    [2, 'y'],
    [3, 'z'],
  ]);
  const finished = new Set([1, 2, 3]);
  const released = [];
  const drop = (id) => {
    const isDeleted = routes.delete(id);
    finished.delete(id);
    if (isDeleted) released.push(id);
  };
  finished.add(4);
  trimOldest(finished, 2, drop);
  assert.deepEqual([...finished], [3, 4]);
  assert.deepEqual([...routes.keys()], [3]);
  assert.deepEqual(released, [1, 2]);
});

test('Bounded: the callback may delete other entries', () => {
  const set = new Set([1, 2, 3, 4, 5]);
  const evicted = [];
  trimOldest(set, 2, (value) => {
    evicted.push(value);
    set.delete(value + 1);
  });
  assert.deepEqual(evicted, [1, 3]);
  assert.deepEqual([...set], [5]);
});

// The guard makes an endless trim fail instead of hanging the test
const guarded = (onEvict) => {
  let calls = 0;
  return (key, value) => {
    calls++;
    if (calls > 100) throw new Error('Endless trim');
    onEvict(key, value);
  };
};

test('Bounded: entries added by the callback do not hang the trim', () => {
  const set = new Set([1, 2, 3]);
  const evicted = [];
  const onEvict = guarded((value) => {
    evicted.push(value);
    set.add(value + 1000);
  });
  trimOldest(set, 1, onEvict);
  assert.deepEqual(evicted, [1, 2, 3]);
  assert.deepEqual([...set], [1001, 1002, 1003]);
});

test('Bounded: entries put back by the callback stay above capacity', () => {
  const cache = new Map();
  for (const key of ['a', 'b', 'c']) cache.set(key, { busy: true });
  const evicted = [];
  const keepBusy = (key, value) => {
    evicted.push(key);
    if (value.busy) cache.set(key, value);
  };
  trimOldest(cache, 2, guarded(keepBusy));
  assert.deepEqual(evicted, ['a', 'b', 'c']);
  assert.deepEqual([...cache.keys()], ['a', 'b', 'c']);
  remember(cache, 'd', { busy: true }, 2, guarded(keepBusy));
  assert.deepEqual([...cache.keys()], ['a', 'b', 'c', 'd']);
  cache.get('b').busy = false;
  cache.get('d').busy = false;
  trimOldest(cache, 2, guarded(keepBusy));
  assert.deepEqual([...cache.keys()], ['a', 'c']);
});

test('Bounded: an error of the callback propagates after the removal', () => {
  const map = new Map([
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  const error = new Error('release failed');
  const onEvict = () => {
    throw error;
  };
  assert.throws(() => trimOldest(map, 1, onEvict), error);
  assert.deepEqual([...map.keys()], ['b', 'c']);
  assert.throws(() => remember(map, 'd', 4, 2, onEvict), error);
  assert.deepEqual([...map.keys()], ['c', 'd']);
});

test('Bounded: an entry that delete refuses is not reported', () => {
  class Pinned extends Set {
    delete(value) {
      return value === 2 ? false : super.delete(value);
    }
  }
  const pinned = new Pinned([1, 2, 3, 4]);
  const evicted = [];
  trimOldest(pinned, 1, (value) => evicted.push(value));
  assert.deepEqual(evicted, [1, 3, 4]);
  assert.deepEqual([...pinned], [2]);
});

test('Bounded: a callback that is not a function is rejected', () => {
  const error = {
    name: 'TypeError',
    message: 'Eviction callback must be a function',
  };
  for (const value of [null, 0, 1, '', 'close', true, {}, []]) {
    const map = new Map([
      ['a', 1],
      ['b', 2],
    ]);
    assert.throws(() => trimOldest(map, 1, value), error);
    assert.throws(() => remember(map, 'c', 3, 1, value), error);
    assert.deepEqual([...map.keys()], ['a', 'b']);
  }
  const set = new Set([1, 2]);
  trimOldest(set, 1, undefined);
  assert.deepEqual([...set], [2]);
});

test('Bounded: the callback works for collections of another realm', () => {
  const map = vm.runInNewContext('new Map([["a", 1], ["b", 2]])');
  const evicted = [];
  trimOldest(map, 1, (key, value) => evicted.push([key, value]));
  assert.deepEqual(evicted, [['a', 1]]);
});
