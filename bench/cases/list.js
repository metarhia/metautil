'use strict';

const metautil = require('../../metautil.js');
const { List } = metautil;

const OPS = 1000000;
const SIZE = 1000;
const INDEX_OPS = 200000;
const CHAIN_SIZE = 100000;
const CHAIN_ROUNDS = 5;

const values = Array.from({ length: CHAIN_SIZE }, (_, i) => i);
const source = List.fromArray(values);
const twice = (value) => [value, value];
const isEven = (value) => value % 2 === 0;
const inc = (value) => value + 1;

module.exports = [
  {
    name: 'list.append-iterate',
    ops: OPS,
    run() {
      const list = new List();
      for (let i = 0; i < OPS; i++) list.append(i);
      let last = 0;
      for (const value of list) last = value;
      return last;
    },
  },
  {
    name: 'list.prepend-drop',
    ops: OPS,
    run() {
      const list = new List();
      for (let i = 0; i < OPS; i++) list.prepend(i);
      list.drop(OPS / 2);
      return list.size;
    },
  },
  {
    name: 'list.index-ops',
    ops: INDEX_OPS,
    run() {
      const list = List.fromArray(values.slice(0, SIZE));
      let sum = 0;
      for (let i = 0; i < INDEX_OPS; i++) {
        const at = (i * 7919) % SIZE;
        sum += list.at(at);
        list.set(-at - 1, i);
        list.insert(at, i);
        list.delete(at);
        list.move(at, SIZE - 1 - at);
      }
      return sum;
    },
  },
  {
    name: 'list.map-filter-flatMap-toReversed',
    ops: CHAIN_SIZE * CHAIN_ROUNDS * 4,
    run() {
      let size = 0;
      for (let i = 0; i < CHAIN_ROUNDS; i++) {
        size += source.map(inc).size;
        size += source.filter(isEven).size;
        size += source.flatMap(twice).size;
        size += source.toReversed().size;
      }
      return size;
    },
  },
];
