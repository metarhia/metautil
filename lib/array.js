'use strict';

const { writeObjectKey } = require('./keys.js');

const sample = (array, random = Math.random) => {
  const index = Math.floor(random() * array.length);
  return array[index];
};

const shuffle = (array, random = Math.random) => {
  // Based on Fisher-Yates shuffle algorithm
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
  return array;
};

const projection = (source, fields) => {
  const result = {};
  for (const key of fields) {
    if (Object.hasOwn(source, key)) {
      writeObjectKey(result, key, source[key]);
    }
  }
  return result;
};

// The list must be partitioned: every item that is before comes first
const partitionPoint = (list, isBefore) => {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = low + ((high - low) >>> 1);
    if (isBefore(list[middle])) low = middle + 1;
    else high = middle;
  }
  return low;
};

const chunksOf = (list, size) => {
  if (!Array.isArray(list)) throw new TypeError('List must be an array');
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new TypeError('Chunk size must be a positive safe integer');
  }
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
};

module.exports = { sample, shuffle, projection, partitionPoint, chunksOf };
