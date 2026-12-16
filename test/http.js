'use strict';

const test = require('node:test');
const assert = require('node:assert');

const metatests = require('metatests');
const metautil = require('..');

metatests.case(
  'HTTP parsers',
  { metautil },
  {
    'metautil.parseHost': [
      ['', 'no-host-name-in-http-headers'],
      ['domain.com', 'domain.com'],
      ['localhost', 'localhost'],
      ['domain.com:8080', 'domain.com'],
      ['localhost:8080', 'localhost'],
      ['[::1]:8080', '::1'],
      ['[2001:db8::1]', '2001:db8::1'],
      ['[2001:db8::1]:443', '2001:db8::1'],
    ],
    'metautil.parseParams': [
      ['a=1&b=2', { a: '1', b: '2' }],
      ['a=1b=2', { a: '1b=2' }],
      ['a=1', { a: '1' }],
      ['a=1&', { a: '1' }],
      ['a=', { a: '' }],
      ['a', { a: '' }],
    ],
    'metautil.parseCookies': [
      ['a=1;b=2', { a: '1', b: '2' }],
      ['a=1 ;b= 2', { a: '1', b: '2' }],
      ['a=1; b = 2 ', { a: '1', b: '2' }],
      ['a=1', { a: '1' }],
    ],
    'metautil.parseRange': [
      ['bytes=1000-2000', { start: 1000, end: 2000 }],
      ['bytes=0-0', { start: 0, end: 0 }],
      ['bytes=1000-', { start: 1000 }],
      ['bytes=-1000', { tail: 1000 }],
      ['bytes=1000 2000', {}],
      ['bytes=10002000', {}],
      ['bytes1000-2000', {}],
      ['1000-2000', {}],
      ['bytes', {}],
      ['=-', {}],
      ['', {}],
    ],
  },
);

test('HTTP: parseCookies retains embedded equals', () => {
  assert.deepStrictEqual(metautil.parseCookies('session=a=b==; flag=1'), {
    session: 'a=b==',
    flag: '1',
  });
});

test('HTTP: parseCookies ignores empty items', () => {
  assert.deepStrictEqual(metautil.parseCookies(''), {});
  assert.deepStrictEqual(metautil.parseCookies('a=b; '), { a: 'b' });
  assert.deepStrictEqual(metautil.parseCookies('a=b;;c=d'), { a: 'b', c: 'd' });
});
