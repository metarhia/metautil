'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert');
const fsp = require('node:fs').promises;
const path = require('node:path');

const metatests = require('metatests');
const metautil = require('..');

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

test('Crypto: cryptoRandom', async () => {
  testRandom(metautil.cryptoRandom);
});

test('Crypto: random', async () => {
  testRandom(metautil.random);
});

const CHARS = 'ABCD';

metatests.case(
  'Crypto: identification utilities',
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
    'metautil.crcToken': [
      ['secret', '123456', '992f'],
      ['secret', '654321', 'ea2f'],
      ['anothersecret', '123456', '71f1'],
      ['', '123456', 'e10a'],
      ['secret', '', '5ebe'],
    ],
    'metautil.generateToken': [
      ['secret', 'ABC', 10, (s) => s.length === 10],
      ['secret', 'AAA', 10, (s) => s.length === 10],
      ['secret', 'A', 10, (s) => s.length === 10],
      ['secret', 'ABC', 0, ''],
      ['secret', 'ABC', -1, ''],
      ['secret', '', 10, ''],
      ['', 'ABC', 10, ''],
    ],
    'metautil.validateToken': [
      [
        'secret',
        'XFHczfaqXaaUmIcKfHNF9YAY4BRaMX5Z4Bx99rsB5UA499mTjmewlrWTKTCp77bc',
        true,
      ],
      [
        'secret',
        'XFHczfaqXaaUmIcKfHNF9YAY4BRaMX5Z4Bx99rsB5UA499mTjmewlrWTKTCp77bK',
        false,
      ],
      [
        'secret',
        '2XpU8oAewXwKJJSQeY0MByY403AyXprFdhB96zPFbpJxlBqHA3GfBYeLxgHxBhhZ',
        false,
      ],
      ['secret', 'WRONG-STRING', false],
      ['secret', '', false],
    ],
  },
);

test('Crypto: hashing passwords', async () => {
  const password = 'password';

  const hash = await metautil.hashPassword(password);
  assert.strictEqual(hash.length, 170);

  const res = metautil.deserializeHash(hash);
  assert.strictEqual(res.params.N, 32768);
  assert.strictEqual(res.params.r, 8);
  assert.strictEqual(res.params.p, 1);
  assert.strictEqual(res.params.maxmem, 67108864);
  assert.strictEqual(res.salt.length, 32);
  assert.strictEqual(res.hash.length, 64);

  const serialized = metautil.serializeHash(res.hash, res.salt);
  assert.strictEqual(serialized.length, 170);

  const valid = await metautil.validatePassword(password, hash);
  assert.strictEqual(valid, true);
  const invalid = await metautil.validatePassword('wrong', hash);
  assert.strictEqual(invalid, false);
});

test('Crypto: md5', async () => {
  const hash = await metautil.md5('./.editorconfig');
  assert.strictEqual(hash, '6d77293c53e23700f4b69f33e9414641');
});

test('Crypto: x509 names', async () => {
  const cert = {
    subject: 'CN=localhost',
    subjectAltName:
      'DNS:example.com, DNS:hello.example.com, DNS:hello1.example.com, ' +
      'DNS:hello2.example.com, ' +
      'IP Address:127.0.0.1, IP Address:0:0:0:0:0:0:0:1',
  };
  const names = metautil.getX509names(cert);
  const expected = [
    'localhost',
    'example.com',
    'hello.example.com',
    'hello1.example.com',
    'hello2.example.com',
  ];
  assert.deepStrictEqual(names, expected);
});

test('Fs: exists', async () => {
  const exists1 = await metautil.exists('./test');
  assert.strictEqual(exists1, true);
  const exists2 = await metautil.exists('./abrvalg');
  assert.strictEqual(exists2, false);
  const exists3 = await metautil.exists('./README.md');
  assert.strictEqual(exists3, true);
});

test('Fs: directoryExists', async () => {
  const exists1 = await metautil.directoryExists('./test');
  assert.strictEqual(exists1, true);
  const exists2 = await metautil.directoryExists('./abrvalg');
  assert.strictEqual(exists2, false);
  const exists3 = await metautil.directoryExists('./README.md');
  assert.strictEqual(exists3, false);
});

test('Fs: fileExists', async () => {
  const exists1 = await metautil.fileExists('./test');
  assert.strictEqual(exists1, false);
  const exists2 = await metautil.fileExists('./abrvalg');
  assert.strictEqual(exists2, false);
  const exists3 = await metautil.fileExists('./README.md');
  assert.strictEqual(exists3, true);
});

test('Fs: ensureDirectory', async () => {
  const created1 = await metautil.ensureDirectory('./abc');
  assert.strictEqual(created1, true);
  const created2 = await metautil.ensureDirectory('./abc');
  assert.strictEqual(created2, true);
  await fsp.rmdir('./abc');
  const created3 = await metautil.ensureDirectory('./LICENSE');
  assert.strictEqual(created3, false);
});

metatests.case(
  'Path functions',
  { metautil },
  {
    'metautil.parsePath': [
      ['', ['']],
      ['file', ['file']],
      ['file.js', ['file']],
      [`example${path.sep}stop`, ['example', 'stop']],
      [`example${path.sep}stop.js`, ['example', 'stop']],
      [`example${path.sep}sub2${path.sep}do.js`, ['example', 'sub2', 'do']],
    ],
  },
);

test('Node: validateToken short input is false', () => {
  const samples = ['', 'a', 'ab', 'abc'];
  for (let i = 0; i < samples.length; i++) {
    assert.strictEqual(metautil.validateToken('secret', samples[i]), false);
  }
});

test('Node: legacy generateToken/validateToken round trip', () => {
  const alphabet = 'ABCDE';
  const token = metautil.generateToken('secret', alphabet, 12);
  assert.strictEqual(token.length, 12);
  assert.strictEqual(metautil.validateToken('secret', token), true);
  const last = token[token.length - 1];
  const replacement = last === '0' ? '1' : '0';
  const broken = token.slice(0, -1) + replacement;
  assert.strictEqual(metautil.validateToken('secret', broken), false);
});

test('Node: malformed scrypt params rejected before work', (t) => {
  let called = false;
  t.mock.method(crypto, 'scrypt', () => {
    called = true;
  });
  const samples = [
    '$scrypt$N=999999999,r=8,p=1,maxmem=67108864$YQ$YQ',
    '$scrypt$N=32768,r=8,p=-1,maxmem=67108864$YQ$YQ',
    '$scrypt$N=32768,r=8,p=1,maxmem=67108864$YQ$',
  ];
  for (let i = 0; i < samples.length; i++) {
    assert.throws(
      () => metautil.validatePassword('password', samples[i]),
      /Invalid scrypt parameters/,
    );
  }
  assert.strictEqual(called, false);
});

test('Node: X509 cert with no SAN', () => {
  const names = metautil.getX509names({ subject: 'CN=localhost' });
  assert.deepStrictEqual(names, ['localhost']);
});

test('Node: filesystem EACCES propagated', async (t) => {
  t.mock.method(fs.promises, 'stat', async () => {
    const error = new Error('denied');
    error.code = 'EACCES';
    throw error;
  });
  await assert.rejects(metautil.exists('./whatever'), { code: 'EACCES' });
});
