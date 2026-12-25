'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const { browserBundle } = require('../scripts/build.js');

const metautil = require('..');

const EXPORTS = [
  'CircularBuffer',
  'Collector',
  'ConsList',
  'Deque',
  'DomainError',
  'Emitter',
  'Error',
  'KeyedSemaphore',
  'Lease',
  'List',
  'ListNode',
  'Pool',
  'Queue',
  'Result',
  'Semaphore',
  'Stack',
  'Struct',
  'TokenBucket',
  'Trie',
  'UnrolledList',
  'anySignal',
  'base64urlToBytes',
  'between',
  'bytesToBase64url',
  'bytesToHex',
  'bytesToIp',
  'bytesToSize',
  'chunksOf',
  'collect',
  'concatBytes',
  'cons',
  'crcToken',
  'cryptoRandom',
  'debounce',
  'deepFreeze',
  'delay',
  'deserializeHash',
  'directoryExists',
  'duration',
  'ensureDirectory',
  'errorToLog',
  'exists',
  'fileExists',
  'fileExt',
  'firstKey',
  'flatObject',
  'generateKey',
  'generateToken',
  'generateUUID',
  'getSignature',
  'getX509names',
  'hasExactKeys',
  'hashPassword',
  'hexToBytes',
  'httpApiCall',
  'intToIp',
  'ipNetwork',
  'ipToBytes',
  'ipToInt',
  'isConstant',
  'isError',
  'isEventDay',
  'isFirstLetter',
  'isFirstLower',
  'isFirstUpper',
  'isHashObject',
  'isInstanceOf',
  'isIntegerInRange',
  'isLoopback',
  'isPlainObject',
  'jsonParse',
  'makePrivate',
  'md5',
  'namespaceByPath',
  'nextEvent',
  'nowDate',
  'nowDateTimeUTC',
  'parseCookies',
  'parseDay',
  'parseEvery',
  'parseHost',
  'parseMonth',
  'parseParams',
  'parsePath',
  'parseRange',
  'partitionPoint',
  'projection',
  'protect',
  'random',
  'receiveBody',
  'remember',
  'replace',
  'resolveRange',
  'sample',
  'serializeArguments',
  'serializeHash',
  'shuffle',
  'sizeToBytes',
  'snakeToCamel',
  'spinalToCamel',
  'split',
  'throttle',
  'timeout',
  'timeoutify',
  'toBool',
  'toBytes',
  'toCamel',
  'toLogLine',
  'toLower',
  'toLowerCamel',
  'toUpperCamel',
  'trimLines',
  'trimOldest',
  'uncons',
  'unflatObject',
  'until',
  'untilAborted',
  'validatePassword',
  'validateToken',
];

const NODE_ONLY = [
  'errorToLog',
  'hashPassword',
  'validatePassword',
  'receiveBody',
  'fileExists',
  'ensureDirectory',
];

test('API: CommonJS root exposes all current documented names', () => {
  assert.deepEqual(Object.keys(metautil).sort(), EXPORTS);
});

test('API: Node named imports and require share the same values', async () => {
  const api = await import('../metautil.js');
  for (const name of EXPORTS) assert.equal(api[name], metautil[name], name);
});

test('API: Node-only exports remain Node-only', () => {
  const order = require('../build.json').order;
  for (let i = 0; i < order.length; i++) {
    const filename = order[i];
    const source = fs.readFileSync(path.join('lib', filename), 'utf8');
    assert.equal(source.includes('node:'), false, filename);
  }
  for (let i = 0; i < NODE_ONLY.length; i++) {
    const name = NODE_ONLY[i];
    assert.equal(typeof metautil[name], 'function');
  }
  const nodeSource = fs.readFileSync(path.join('lib', 'node.js'), 'utf8');
  assert.equal(nodeSource.includes('node:'), true);
});

test('API: expected package entry metadata', () => {
  const pkg = require('../package.json');
  assert.equal(pkg.main, 'metautil.js');
  assert.equal(pkg.types, 'metautil.d.ts');
  assert.deepEqual(pkg.browser, { './metautil.js': './metautil.mjs' });
});

test('Build: generated artifact unchanged', () => {
  const file = path.join(__dirname, '../metautil.mjs');
  assert.equal(fs.readFileSync(file, 'utf8'), browserBundle());
});
