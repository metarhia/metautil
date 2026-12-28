'use strict';

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const metautil = require('..');
const { toLogLine, errorToLog } = metautil;

const ESC = String.fromCharCode(27);
const LINE = String.fromCharCode(0x2028);
const FORGED = `x\r\n23:00:00  W1  info  Forged${ESC}[2K${LINE}end`;
// Control and format characters, separators of lines and paragraphs
const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

const throwAlways = () => {
  throw new Error('No');
};

const withStack = (message, stack) =>
  Object.assign(new Error(message), { stack });

test('toLogLine: a text of a client stays on one short line', () => {
  const text = toLogLine(FORGED);
  assert.strictEqual(UNSAFE.test(text), false, text);
  const expected =
    'x\\u{d}\\u{a}23:00:00  W1  info  Forged\\u{1b}[2K\\u{2028}end';
  assert.strictEqual(text, expected);
  assert.strictEqual(toLogLine('/файл a.txt?v=1'), '/файл a.txt?v=1');
  assert.strictEqual(toLogLine(''), '');
  const invisible = `a${String.fromCodePoint(0x202e, 0xfeff, 0xe0001)}b`;
  assert.strictEqual(toLogLine(invisible), 'a\\u{202e}\\u{feff}\\u{e0001}b');
});

test('toLogLine: the limit counts characters before they are escaped', () => {
  assert.strictEqual(toLogLine('x'.repeat(200)), 'x'.repeat(200));
  assert.strictEqual(toLogLine('x'.repeat(201)), `${'x'.repeat(200)}...`);
  assert.strictEqual(toLogLine('x'.repeat(5000), 1000).length, 1003);
  assert.strictEqual(toLogLine('\n'.repeat(4), 3), `${'\\u{a}'.repeat(3)}...`);
  assert.strictEqual(toLogLine('text', 4), 'text');
  assert.strictEqual(toLogLine('text', 0), '...');
});

test('errorToLog: only the frames of an error have lines of their own', () => {
  const inner = vm.runInNewContext('(text) => new RangeError(text)')(FORGED);
  const message = `${FORGED}\n    at forged (a.js:1:1)`;
  const error = new metautil.Error(message, { code: 400, cause: inner });
  const lines = errorToLog(error).split('\n');
  assert.ok(lines[0].startsWith('Error: x\\u{d}'), lines[0]);
  assert.ok(lines[0].includes('at forged (a.js:1:1)'), lines[0]);
  const isKnown = (line) => /^(Cause: | {4}at )/.test(line);
  assert.ok(lines.slice(1).every(isKnown), lines.join('\n'));
  assert.ok(lines[1].includes(__filename), lines[1]);
  const causes = lines.filter((line) => line.startsWith('Cause: RangeError: '));
  assert.strictEqual(causes.length, 1);
  for (const line of lines) assert.strictEqual(UNSAFE.test(line), false, line);
  error.message = 'changed later';
  const changed = errorToLog(error).split('\n');
  assert.ok(changed[0].startsWith('Error: x\\u{d}'), changed[0]);
  assert.ok(changed[1].startsWith('Cause: '), changed[1]);
});

test('errorToLog: fields written by a client add no lines', () => {
  const stack = 'x\n203.0.113.9\tCALL\tadmin/drop\tOK';
  const list = [
    { message: '', stack },
    { message: 'x', stack: `x${'\n'.repeat(10000)}` },
    { message: { toString: 0 } },
    { message: { toString: 0 }, stack },
    { stack: 1, cause: { cause: [] } },
  ];
  for (const fields of list) {
    const own = Object.assign(new Error('Own'), fields);
    const outer = new Error('Outer', { cause: fields });
    for (const value of [fields, own, outer]) {
      const lines = errorToLog(value).split('\n').slice(1);
      for (const line of lines) assert.match(line, /^( {4}at |Cause: )/);
      assert.ok(lines.length < 100);
    }
  }
  const forged = { constructor: { name: 'Error' }, message: 'x', stack };
  assert.strictEqual(errorToLog(forged), 'x');
});

test('errorToLog: the number of frames and causes has a limit', () => {
  const frames = '\n    at a (b.js:1:1)'.repeat(1000);
  const long = withStack('Long', `Error: Long${frames}`);
  assert.strictEqual(errorToLog(long).split('\n').length, 51);
  const exact = withStack('Long', `Error: Long${'\n    at x'.repeat(50)}`);
  assert.strictEqual(errorToLog(exact), exact.stack);
  const wide = withStack('x'.repeat(5000), `Error: ${'x'.repeat(5000)}`);
  assert.strictEqual(errorToLog(wide).length, 1003);
  const loop = withStack('loop', 'Error: loop');
  loop.cause = loop;
  const text = 'Error: loop\nCause: '.repeat(4);
  assert.strictEqual(errorToLog(loop), `${text}Error: loop`);
});

test('errorToLog: the text of a stack without its message', () => {
  const shortened = new Error('one\ntwo');
  assert.match(shortened.stack, /one\ntwo\n {4}at /);
  shortened.message = 'one';
  assert.match(errorToLog(shortened), /^Error: one\n {4}at /);
  assert.match(errorToLog(new TypeError('')), /^TypeError\n {4}at /);
  const foreign = vm.runInNewContext('new TypeError("Not here")');
  assert.match(errorToLog(foreign), /^TypeError: Not here\n {4}at /);
  assert.strictEqual(errorToLog(withStack('bare', '')), 'Error: bare');
  assert.strictEqual(errorToLog(withStack('bare', undefined)), 'Error: bare');
  assert.strictEqual(errorToLog(withStack('', '')), 'Error');
});

test('errorToLog: any thrown value has a text', () => {
  const unreadable = 'Error without a readable text';
  const bad = new Error('x');
  Object.defineProperty(bad, 'stack', { get: throwAlways });
  const trap = new Proxy({}, { get: throwAlways, getPrototypeOf: throwAlways });
  assert.strictEqual(errorToLog(bad), unreadable);
  assert.strictEqual(errorToLog(trap), unreadable);
  assert.strictEqual(errorToLog(Object.create(null)), unreadable);
  const half = withStack('half', 'Error: half\n    at x');
  Object.defineProperty(half, 'cause', { get: throwAlways });
  const halfText = `Error: half\n    at x\nCause: ${unreadable}`;
  assert.strictEqual(errorToLog(half), halfText);
  assert.strictEqual(errorToLog('a\nb'), 'a\\u{a}b');
  assert.strictEqual(errorToLog({ message: 'a\nb' }), 'a\\u{a}b');
  assert.strictEqual(errorToLog({ message: '' }), '[object Object]');
  assert.strictEqual(errorToLog(undefined), 'undefined');
  assert.strictEqual(errorToLog(null), 'null');
  const values = [bad, trap, { message: Symbol('a') }, Symbol('a'), 0n];
  values.push(() => {}, null, undefined, new Error(''));
  for (const cause of values) {
    const text = errorToLog(new Error('Outer', { cause }));
    assert.match(text, /^Error: Outer\n {4}at /);
    assert.ok(errorToLog(cause).length > 0);
  }
});
