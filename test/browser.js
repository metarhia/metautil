'use strict';

const test = require('node:test');
const assert = require('node:assert');

const metatests = require('metatests');

const nodeMajorVersion = parseInt(process.version.slice(1).split('.')[0], 10);
if (nodeMajorVersion < 19) {
  test.skip('Browser tests require Node.js >= 19', () => {});
  process.exit(0);
}

const metautil = require('../lib/browser.js');

const testRandom = (random) => {
  assert.strictEqual(random(100, 100), 100);
  assert.strictEqual(random(-100, -100), -100);
  assert.strictEqual(random(0, 0), 0);
  for (let i = 0; i < 200; i++) {
    const fraction = random();
    assert(fraction >= 0 && fraction < 1);
    const upTo = random(100);
    assert(Number.isInteger(upTo) && upTo >= 0 && upTo <= 100);
    const between = random(100, 200);
    assert(Number.isInteger(between) && between >= 100 && between <= 200);
  }
};

test('Browser crypto: cryptoRandom', async () => {
  testRandom(metautil.cryptoRandom);
});

test('Browser crypto: random', async () => {
  testRandom(metautil.random);
});

const CHARS = 'ABCD';

metatests.case(
  'Browser crypto: identification utilities',
  { metautil },
  {
    'metautil.generateKey': [
      [CHARS, 5, (s) => s.split('').every((c) => CHARS.includes(c))],
      [CHARS, 5, (s) => s.length === 5],
      ['AAA', 5, 'AAAAA'],
      ['A', 5, 'AAAAA'],
      [CHARS, 0, ''],
      [CHARS, -1, ''],
    ],
  },
);

const BROWSER_SAFE = [
  'Queue',
  'Stack',
  'Deque',
  'CircularBuffer',
  'Collector',
  'Emitter',
  'Result',
  'Struct',
  'ConsList',
  'List',
  'Pool',
  'Semaphore',
  'Trie',
  'UnrolledList',
  'collect',
  'timeoutify',
  'parseCookies',
  'flatObject',
  'unflatObject',
];

const NODE_ONLY = [
  'hashPassword',
  'validatePassword',
  'receiveBody',
  'fileExists',
  'ensureDirectory',
];

test('Browser: bundle exports browser-safe CommonJS symbols', async () => {
  const browser = await import('../metautil.mjs');
  const node = require('..');
  for (let i = 0; i < BROWSER_SAFE.length; i++) {
    const name = BROWSER_SAFE[i];
    assert.strictEqual(typeof browser[name], typeof node[name]);
  }
});

test('Browser: Node-only names not exported', async () => {
  const browser = await import('../metautil.mjs');
  for (let i = 0; i < NODE_ONLY.length; i++) {
    assert.strictEqual(browser[NODE_ONLY[i]], undefined);
  }
});

test('Browser: core behavior agrees with CJS', async () => {
  const browser = await import('../metautil.mjs');
  const node = require('..');
  assert.strictEqual(browser.Result.fail(null).ok, node.Result.fail(null).ok);
  assert.strictEqual(browser.Result.fail(null).ok, false);
  const browserQueue = new browser.Queue();
  const nodeQueue = new node.Queue();
  browserQueue.enqueue(1);
  browserQueue.enqueue(2);
  nodeQueue.enqueue(1);
  nodeQueue.enqueue(2);
  assert.strictEqual(browserQueue.dequeue(), nodeQueue.dequeue());
  assert.strictEqual(browserQueue.dequeue(), nodeQueue.dequeue());
  assert.deepStrictEqual(await new browser.Collector([]), {});
  assert.deepStrictEqual(await new node.Collector([]), {});
  const BrowserUser = browser.Struct.mutable('BrowserUser', {
    id: 0,
    name: '',
  });
  const user = new BrowserUser({ id: 1, name: 'A' });
  const branched = user.branch({ name: 'B' });
  assert.strictEqual(branched.id, 1);
  assert.strictEqual(branched.name, 'B');
  const emitter = new browser.Emitter();
  const iterator = emitter.toAsyncIterable('e')[Symbol.asyncIterator]();
  emitter.emit('e', 1);
  emitter.emit('e', 2);
  emitter.emit('e', 3);
  assert.strictEqual((await iterator.next()).value, 1);
  assert.strictEqual((await iterator.next()).value, 2);
  assert.strictEqual((await iterator.next()).value, 3);
});

test('Browser: current incidental internal exports tracked', async () => {
  const browser = await import('../metautil.mjs');
  const node = require('..');
  assert.strictEqual(typeof browser.UnrolledNode, 'function');
  assert.strictEqual(typeof browser.NodePool, 'function');
  assert.strictEqual(node.UnrolledNode, undefined);
  assert.strictEqual(node.NodePool, undefined);
});
