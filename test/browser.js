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

const NODE_ONLY = new Set([
  'crcToken',
  'deserializeHash',
  'directoryExists',
  'ensureDirectory',
  'errorToLog',
  'exists',
  'fileExists',
  'generateToken',
  'getX509names',
  'hashPassword',
  'httpApiCall',
  'intToIp',
  'ipToInt',
  'md5',
  'parsePath',
  'receiveBody',
  'serializeHash',
  'validatePassword',
  'validateToken',
]);

test('Browser: exports exactly the shared public API', async () => {
  const browser = await import('../metautil.mjs');
  const node = require('..');
  const shared = Object.keys(node).filter((name) => !NODE_ONLY.has(name));
  assert.deepStrictEqual(Object.keys(browser).sort(), shared.sort());
  for (const name of shared) {
    assert.strictEqual(typeof browser[name], typeof node[name], name);
  }
});

test('Browser: scoped work releases resources on failure', async () => {
  const { Pool, Semaphore } = await import('../metautil.mjs');
  const pool = new Pool();
  const semaphore = new Semaphore({ concurrency: 1 });
  pool.add('db');
  await assert.rejects(
    semaphore.run(() =>
      pool.run(async (resource) => {
        throw new Error(resource);
      }),
    ),
    /db/,
  );
  assert.strictEqual(pool.isFree('db'), true);
  assert.strictEqual(semaphore.empty, true);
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
