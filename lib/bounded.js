'use strict';

const BOUNDED_CAPACITY_ERROR =
  'Capacity must be a non-negative safe integer or Infinity';

// `size > NaN` is always false: an invalid capacity would evict nothing
const checkBounded = (collection, capacity, onEvict) => {
  if (typeof collection?.size !== 'number') {
    throw new TypeError('Collection must be a Map or a Set');
  }
  if (onEvict !== undefined && typeof onEvict !== 'function') {
    throw new TypeError('Eviction callback must be a function');
  }
  if (capacity === Infinity) return;
  if (!Number.isSafeInteger(capacity) || capacity < 0) {
    throw new TypeError(BOUNDED_CAPACITY_ERROR);
  }
};

// Map and Set iterate in insertion order and their iterators stay valid
// while entries are deleted, also by the callback. It gets an entry that
// is already removed, so it can delete it again or release what it held.
// One pass over the initial number of entries: a callback that puts entries
// back leaves the collection above capacity instead of looping forever
const evictOldest = (collection, capacity, onEvict) => {
  if (collection.size <= capacity) return;
  let left = collection.size;
  for (const entry of collection.entries()) {
    if (collection.size <= capacity || left-- === 0) return;
    const isEvicted = collection.delete(entry[0]);
    if (isEvicted && onEvict) onEvict(entry[0], entry[1]);
  }
};

const trimOldest = (collection, capacity, onEvict) => {
  checkBounded(collection, capacity, onEvict);
  evictOldest(collection, capacity, onEvict);
};

// A value replaced under its own key is not evicted
const remember = (map, key, value, capacity, onEvict) => {
  checkBounded(map, capacity, onEvict);
  map.delete(key);
  map.set(key, value);
  evictOldest(map, capacity, onEvict);
  return value;
};

module.exports = { trimOldest, remember };
