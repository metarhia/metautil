'use strict';

const metautil = require('../../metautil.js');
const { Queue, Stack, CircularBuffer, UnrolledList } = metautil;

const OPS = 1000000;

module.exports = [
  {
    name: 'queue.push-pop',
    ops: OPS,
    run() {
      const queue = new Queue();
      for (let i = 0; i < OPS; i++) queue.enqueue(i);
      let last = 0;
      for (let i = 0; i < OPS; i++) last = queue.dequeue();
      return last;
    },
  },
  {
    name: 'stack.push-pop',
    ops: OPS,
    run() {
      const stack = new Stack();
      for (let i = 0; i < OPS; i++) stack.push(i);
      let last = 0;
      for (let i = 0; i < OPS; i++) last = stack.pop();
      return last;
    },
  },
  {
    name: 'circular.push-shift',
    ops: OPS,
    run() {
      const buffer = new CircularBuffer();
      for (let i = 0; i < OPS; i++) buffer.push(i);
      let last = 0;
      for (let i = 0; i < OPS; i++) last = buffer.shift();
      return last;
    },
  },
  {
    name: 'unrolled.enqueue-dequeue',
    ops: OPS,
    run() {
      const list = new UnrolledList({ nodeSize: 1024, poolSize: 2 });
      for (let i = 0; i < OPS; i++) list.enqueue(i);
      let last = 0;
      for (let i = 0; i < OPS; i++) last = list.dequeue();
      return last;
    },
  },
];
