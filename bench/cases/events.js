'use strict';

const { Emitter } = require('../../metautil.js');

const emitCase = (listeners) => ({
  name: `emit.listeners-${listeners}`,
  ops: 100000,
  async run() {
    const emitter = new Emitter({ maxListeners: Math.max(listeners, 1) });
    for (let i = 0; i < listeners; i++) emitter.on('e', () => {});
    for (let i = 0; i < 100000; i++) await emitter.emit('e', i);
    return listeners;
  },
});

module.exports = [
  emitCase(0),
  emitCase(1),
  emitCase(5),
  {
    name: 'iterator.buffered',
    ops: 100000,
    async run() {
      const emitter = new Emitter();
      const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
      for (let i = 0; i < 100000; i++) emitter.emit('e', i);
      let last = 0;
      for (let i = 0; i < 100000; i++) last = (await iterator.next()).value;
      await iterator.return();
      return last;
    },
  },
];
