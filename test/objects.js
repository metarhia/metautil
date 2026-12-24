'use strict';

const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const metatests = require('metatests');
const metautil = require('..');

test('Object: writeObjectKey is not a package export', () => {
  assert.strictEqual(metautil.writeObjectKey, undefined);
});

test('Object: projection and serialization preserve special own keys', () => {
  const source = { ['__proto__']: { x: 1 }, constructor: 2, prototype: 3 };
  const fields = Object.keys(source);
  const result = metautil.projection(source, fields);
  assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
  assert.deepStrictEqual(result, source);
  const serialized = metautil.serializeArguments(fields, source);
  assert.deepStrictEqual(JSON.parse(serialized), source);
});

test('Object: makePrivate', () => {
  const obj = {
    field: 'value',
    CONSTANT: 1000,
    method(a, b) {
      return a + b;
    },
  };
  const iface = metautil.makePrivate(obj);
  assert.notStrictEqual(iface, obj);
  assert.strictEqual(iface.field, undefined);
  assert.strictEqual(iface.CONSTANT, 1000);
  assert.strictEqual(iface.method(3, 5), 8);
});

test('Object: protect', () => {
  const obj1 = {
    field1: 'value1',
    module1: {
      method(a, b) {
        return a + b;
      },
    },
  };
  const obj2 = {
    field2: 'value2',
    module2: {
      method(a, b) {
        return a + b;
      },
    },
  };
  metautil.protect(['module1'], obj1, obj2);
  obj1.module1.method = () => {};
  assert.strictEqual(obj1.module1.method(3, 5), undefined);
  assert.throws(() => {
    obj2.module2.method = () => {};
  }, TypeError);
  assert.strictEqual(obj2.module2.method(3, 5), 8);
});

test('Introspection: getSignature', async () => {
  const method = ({ a, b, c }) => ({ a, b, c });
  const signature = metautil.getSignature(method);
  assert.deepStrictEqual(signature, ['a', 'b', 'c']);
});

metatests.case(
  'Serialization',
  { metautil },
  {
    'metautil.jsonParse': [
      ['{}', {}],
      ['{ "a": 5 }', { a: 5 }],
      ['{', null],
      ['', null],
      [null, null],
      [undefined, null],
    ],
  },
);

test('Object: flatFields with keys names', () => {
  const source = {
    name: { first: 'Andrew', second: 'Johnson' },
    old: true,
    parent: { mother: 'Eva', father: 'Adam' },
    grandParent: { grandmother: 'Kate', grandfather: 'Fill' },
  };
  const expected = {
    nameFirst: 'Andrew',
    nameSecond: 'Johnson',
    old: true,
    parentMother: 'Eva',
    parentFather: 'Adam',
    grandParent: { grandmother: 'Kate', grandfather: 'Fill' },
  };

  const result = metautil.flatObject(source, ['name', 'parent']);

  assert.deepStrictEqual(result, expected);
});

test('Object: flatFields duplicate key', () => {
  const source = {
    name: { first: 'Andrew', second: 'Johnson' },
    nameFirst: 'Andrew',
    old: true,
    parent: { mother: 'Eva', father: 'Adam' },
  };

  assert.throws(
    () => metautil.flatObject(source),
    new Error('Can not combine keys: key "nameFirst" already exists'),
  );
});

test('Object: unflatFields with key names', () => {
  const fieldNames = ['name', 'parent'];

  const source = {
    nameFirst: 'Andrew',
    nameSecond: 'Johnson',
    old: true,
    avoid: [1, 2, 3],
    parentMother: 'Eva',
    parentFather: 'Adam',
  };

  const expected = {
    name: { first: 'Andrew', second: 'Johnson' },
    old: true,
    avoid: [1, 2, 3],
    parent: { mother: 'Eva', father: 'Adam' },
  };

  const result = metautil.unflatObject(source, fieldNames);

  assert.deepStrictEqual(result, expected);
});

test('Object: unflatFields naming collision', () => {
  const fieldNames = ['name', 'parent'];

  const source = {
    nameFirst: 'Andrew',
    nameSecond: 'Johnson',
    old: true,
    avoid: [1, 2, 3],
    name: 'John',
    parentMother: 'Eva',
    parentFather: 'Adam',
  };

  assert.throws(
    () => metautil.unflatObject(source, fieldNames),
    new Error('Can not combine keys: key "name" already exists'),
  );
});

test('Object: namespaceByPath', () => {
  const ns = {
    module1: {
      method(a, b) {
        return a + b;
      },
    },
    module2: {
      method(a, b) {
        return a + b;
      },
    },
  };
  const ent1 = metautil.namespaceByPath(ns, 'module2.method');
  assert.strictEqual(ent1, ns.module2.method);
  const ent2 = metautil.namespaceByPath(ns, 'module1.unknown');
  assert.strictEqual(ent2, null);
  const ent3 = metautil.namespaceByPath(ns, 'module3.method');
  assert.strictEqual(ent3, null);
  const ent4 = metautil.namespaceByPath(ns, 'unknown.unknown');
  assert.strictEqual(ent4, null);
  const ent5 = metautil.namespaceByPath(ns, 'module1');
  assert.strictEqual(ent5, ns.module1);
  const ent6 = metautil.namespaceByPath(ns, 'module3');
  assert.strictEqual(ent6, null);
  const ent7 = metautil.namespaceByPath(ns, '');
  assert.strictEqual(ent7, null);
});

test('Object: flatFields', () => {
  const source = {
    name: { first: 'Andrew', second: 'Johnson' },
    old: true,
    avoid: [1, 2, 3],
    parent: { mother: 'Eva', father: 'Adam' },
  };
  const expected = {
    nameFirst: 'Andrew',
    nameSecond: 'Johnson',
    old: true,
    avoid: [1, 2, 3],
    parentMother: 'Eva',
    parentFather: 'Adam',
  };

  const result = metautil.flatObject(source);

  assert.deepStrictEqual(result, expected);
});

metatests.case(
  'Object: serializeArguments',
  { metautil },
  {
    'metautil.serializeArguments': [
      [['a', 'b'], { a: 1, b: 2 }, '{"a":1,"b":2}'],
      [['a', 'b', 'c'], { a: 1, b: 2 }, '{"a":1,"b":2}'],
      [['a', 'b'], { a: 1, b: 2, c: 3 }, '{"a":1,"b":2}'],
      [[], { a: 1, b: 2 }, '{}'],
      [['a', 'b'], {}, '{}'],
    ],
  },
);

test('Object: firstKey', () => {
  const obj1 = { '1key': 'value1', Akey: 'value2', bkey: 'value3' };
  assert.strictEqual(metautil.firstKey(obj1), 'Akey');

  const obj2 = { 1: 'value1', 2: 'value2', 3: 'value3' };
  assert.strictEqual(metautil.firstKey(obj2), undefined);

  const obj3 = {};
  assert.strictEqual(metautil.firstKey(obj3), undefined);

  const obj4 = { 1: 'value1', a: 'value2', B: 'value3', c: 'value4' };
  assert.strictEqual(metautil.firstKey(obj4), 'a');

  const obj5 = { Z: 'value1', A: 'value2', B: 'value3' };
  assert.strictEqual(metautil.firstKey(obj5), 'Z');

  const obj6 = { z: 'value1', a: 'value2', b: 'value3' };
  assert.strictEqual(metautil.firstKey(obj6), 'z');
});

test('Object: isInstanceOf', () => {
  const date = new Date();
  assert.strictEqual(metautil.isInstanceOf(date, 'Date'), true);
  assert.strictEqual(metautil.isInstanceOf(date, 'Object'), false);

  const arr = [1, 2, 3];
  assert.strictEqual(metautil.isInstanceOf(arr, 'Array'), true);
  assert.strictEqual(metautil.isInstanceOf(arr, 'Object'), false);
  assert.strictEqual(metautil.isInstanceOf(arr, 'Date'), false);

  class TestClass {}
  const instance = new TestClass();
  assert.strictEqual(metautil.isInstanceOf(instance, 'TestClass'), true);
  assert.strictEqual(metautil.isInstanceOf(instance, 'Object'), false);

  const obj = { a: 1, b: 2 };
  assert.strictEqual(metautil.isInstanceOf(obj, 'Object'), true);
  assert.strictEqual(metautil.isInstanceOf(obj, 'Array'), false);

  assert.strictEqual(metautil.isInstanceOf(null, 'Object'), false);
  assert.strictEqual(metautil.isInstanceOf(null, 'Date'), false);

  assert.strictEqual(metautil.isInstanceOf(undefined, 'Object'), false);
  assert.strictEqual(metautil.isInstanceOf(undefined, 'Date'), false);

  assert.strictEqual(metautil.isInstanceOf(42, 'Number'), true);
  assert.strictEqual(metautil.isInstanceOf('hello', 'String'), true);
  assert.strictEqual(metautil.isInstanceOf(true, 'Boolean'), true);

  const fn = () => {};
  assert.strictEqual(metautil.isInstanceOf(fn, 'Function'), true);
  assert.strictEqual(metautil.isInstanceOf(fn, 'Object'), false);

  const regex = /test/;
  assert.strictEqual(metautil.isInstanceOf(regex, 'RegExp'), true);
  assert.strictEqual(metautil.isInstanceOf(regex, 'Object'), false);
});

test('Objects: flatObject undefined own collision', () => {
  const source = {
    name: { first: 'x' },
    nameFirst: undefined,
  };
  assert.throws(
    () => metautil.flatObject(source),
    new Error('Can not combine keys: key "nameFirst" already exists'),
  );
});

test('Objects: unflatObject prototype-safe', () => {
  const before = Object.prototype.constructor;
  const result = metautil.unflatObject({ constructorX: 'v' }, ['constructor']);
  assert.strictEqual(Object.prototype.constructor, before);
  assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
  const descriptor = Object.getOwnPropertyDescriptor(result, 'constructor');
  assert.deepStrictEqual(descriptor.value, { x: 'v' });
});

test('Objects: safe __proto__ own keys', () => {
  const payload = { a: 1 };
  const source = Object.fromEntries([['__proto__', payload]]);
  const result = metautil.unflatObject(source, ['name']);
  assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
  assert.strictEqual(Object.hasOwn(result, '__proto__'), true);
  const descriptor = Object.getOwnPropertyDescriptor(result, '__proto__');
  assert.strictEqual(descriptor.value, payload);
  assert.strictEqual({}.a, undefined);
});

test('getSignature: first argument of handlers with context', () => {
  const { getSignature } = metautil;
  const handlers = {
    method({ text, lang }, context) {
      return [text, lang, context];
    },
    async handle({ text, lang }, context = {}) {
      return [text, lang, context];
    },
  };
  const regular = function format({ text, lang }, context) {
    return [text, lang, context];
  };
  const asyncFn = async function ({ text, lang } = {}, context) {
    return [text, lang, context];
  };
  const arrow = ({ text, lang }, context) => [text, lang, context];
  const asyncArrow = async ({ text, lang }, context) => [text, lang, context];
  for (const fn of [
    regular,
    asyncFn,
    arrow,
    asyncArrow,
    ...Object.values(handlers),
  ]) {
    assert.deepStrictEqual(getSignature(fn), ['text', 'lang']);
  }
  assert.deepStrictEqual(
    getSignature(({ text }) => text),
    ['text'],
  );
  const handler = ({ text }, context) => [text, context];
  assert.deepStrictEqual(getSignature(handler), ['text']);
});

test('getSignature: source keys, aliases and simple defaults', () => {
  const handler = ({
    text: value = 'a, }',
    lang = 'en',
    flags = [],
    options = {},
    count = -1,
  } = {}) => [value, lang, flags, options, count];
  handler.toString = () => '() => send({ wrong })';
  assert.deepStrictEqual(metautil.getSignature(handler), [
    'text',
    'lang',
    'flags',
    'options',
    'count',
  ]);
});

test('getSignature: ignore function bodies and unsupported patterns', () => {
  const key = 'name';
  const handlers = [
    () => process.send({ x: 1 }),
    (message) => process.send({ message }),
    (arg = { x: 1 }) => arg,
    (arg, { name }) => [arg, name],
    function send() {
      return process.send({ x: 1 });
    },
    ({ text, ...rest }) => [text, rest],
    ({ text, meta: { id } }) => [text, id],
    ({ [key]: value }) => value,
    ({ text, value = Math.random() }) => [text, value],
    ([{ text }]) => text,
    Math.max,
  ];
  for (const fn of handlers) {
    assert.deepStrictEqual(metautil.getSignature(fn), []);
  }
});

test('isPlainObject: object literals and null prototype objects', () => {
  assert.strictEqual(metautil.isPlainObject({}), true);
  assert.strictEqual(metautil.isPlainObject({ a: { b: 1 } }), true);
  assert.strictEqual(metautil.isPlainObject(Object.create(null)), true);
  const created = Object.create(Object.prototype);
  assert.strictEqual(metautil.isPlainObject(created), true);
  assert.strictEqual(metautil.isPlainObject(JSON.parse('{"a":1}')), true);
  const special = JSON.parse('{"__proto__":1,"constructor":2}');
  assert.strictEqual(metautil.isPlainObject(special), true);
  assert.strictEqual(metautil.isPlainObject(Object.freeze({ a: 1 })), true);
});

test('isPlainObject: refuse other values', () => {
  class Example {}
  const values = [
    null,
    undefined,
    true,
    0,
    1n,
    'text',
    Symbol('s'),
    () => {},
    function named() {},
    Example,
    [],
    [{}],
    new Example(),
    new Date(),
    new Map(),
    new Set(),
    new WeakMap(),
    /x/,
    new Error('e'),
    Promise.resolve(),
    Buffer.from('a'),
    new Uint8Array(1),
    new ArrayBuffer(1),
    new String('boxed'),
    new Number(1),
    Object.create({}),
    Object.create(Object.create(null)),
    globalThis,
  ];
  for (const value of values) {
    assert.strictEqual(metautil.isPlainObject(value), false);
  }
});

test('isPlainObject: stricter than isHashObject', () => {
  class Example {}
  const values = [new Date(), new Map(), new Example(), Object.create({})];
  for (const value of values) {
    assert.strictEqual(metautil.isHashObject(value), true);
    assert.strictEqual(metautil.isPlainObject(value), false);
  }
});

test('isPlainObject: objects of another realm', () => {
  const context = vm.createContext({});
  const run = (source) => vm.runInContext(source, context);
  const literal = run('({ a: 1 })');
  assert.notStrictEqual(Object.getPrototypeOf(literal), Object.prototype);
  assert.strictEqual(metautil.isPlainObject(literal), true);
  assert.strictEqual(metautil.isPlainObject(run('Object.create(null)')), true);
  assert.strictEqual(metautil.isPlainObject(run('new Object()')), true);
  const parsed = run(`JSON.parse('{"a":{"b":1}}')`);
  assert.strictEqual(metautil.isPlainObject(parsed), true);
  assert.strictEqual(metautil.isPlainObject(parsed.a), true);
  assert.strictEqual(metautil.isPlainObject(run('Object.prototype')), true);
  const fresh = vm.runInNewContext('({})');
  assert.strictEqual(metautil.isPlainObject(fresh), true);
  const sources = [
    '[]',
    '[{}]',
    'new Date()',
    'new Map()',
    'new (class Example {})()',
    'Object.create({})',
    '(() => {})',
    'new Uint8Array(1)',
    'Object.setPrototypeOf([], Object.prototype)',
    'Object.setPrototypeOf([], null)',
  ];
  for (const source of sources) {
    assert.strictEqual(metautil.isPlainObject(run(source)), false, source);
  }
});

test('isPlainObject: refuse forged prototypes', () => {
  const ForeignObject = vm.runInNewContext('Object');
  const constructors = [
    Object,
    ForeignObject,
    function Object() {},
    class Object {},
    Object.bind(null),
    new Proxy(Object, {}),
    'function Object() { [native code] }',
    { name: 'Object' },
    Function,
    undefined,
  ];
  for (const constructor of constructors) {
    const prototype = Object.create(null);
    prototype.constructor = constructor;
    const value = Object.create(prototype);
    assert.strictEqual(metautil.isPlainObject(value), false);
  }
  const renamed = () => {};
  Object.defineProperty(renamed, 'name', { value: 'Object' });
  renamed.toString = () => Function.prototype.toString.call(Object);
  const prototype = Object.create(null, { constructor: { value: renamed } });
  assert.strictEqual(metautil.isPlainObject(Object.create(prototype)), false);
  const inherited = Object.create(Object.prototype);
  assert.strictEqual(inherited.constructor, Object);
  assert.strictEqual(metautil.isPlainObject(Object.create(inherited)), false);
  let calls = 0;
  const getter = {
    get() {
      calls++;
      return Object;
    },
  };
  const accessor = Object.create(null, { constructor: getter });
  assert.strictEqual(metautil.isPlainObject(Object.create(accessor)), false);
  assert.strictEqual(calls, 0);
});

test('isPlainObject: a realm with a replaced constructor fails closed', () => {
  const source = `
    Object.prototype.constructor = function Object() {};
    ({ a: 1 })
  `;
  assert.strictEqual(metautil.isPlainObject(vm.runInNewContext(source)), false);
});

test('isPlainObject: only arrays are refused despite a plain prototype', () => {
  const bare = Object.setPrototypeOf([], null);
  assert.strictEqual(metautil.isPlainObject(bare), false);
  const plain = Object.setPrototypeOf([], Object.prototype);
  assert.strictEqual(metautil.isPlainObject(plain), false);
  const date = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.strictEqual(metautil.isPlainObject(date), true);
  assert.strictEqual(metautil.isPlainObject(Math), true);
});

test('isPlainObject: a proxy is judged by its traps', () => {
  assert.strictEqual(metautil.isPlainObject(new Proxy({}, {})), true);
  assert.strictEqual(metautil.isPlainObject(new Proxy([], {})), false);
  assert.strictEqual(metautil.isPlainObject(new Proxy(new Date(), {})), false);
  const error = new Error('Trap failed');
  const handler = {
    getPrototypeOf() {
      throw error;
    },
  };
  const failing = new Proxy({}, handler);
  assert.throws(() => metautil.isPlainObject(failing), error);
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => metautil.isPlainObject(proxy), TypeError);
});

const { hasExactKeys } = metautil;

test('hasExactKeys: the same keys in any order', () => {
  const names = ['id', 'type', 'data'];
  assert.strictEqual(hasExactKeys({ id: 1, type: 2, data: 3 }, names), true);
  assert.strictEqual(hasExactKeys({ data: 3, id: 1, type: 2 }, names), true);
  const empty = { type: undefined, data: null, id: 0 };
  assert.strictEqual(hasExactKeys(empty, names), true);
  assert.strictEqual(hasExactKeys({ 1: 'a', 0: 'b' }, ['0', '1']), true);
  assert.strictEqual(hasExactKeys({}, []), true);
  assert.strictEqual(hasExactKeys(Object.create(null), []), true);
  assert.deepStrictEqual(names, ['id', 'type', 'data']);
});

test('hasExactKeys: extra and missing keys', () => {
  const names = ['id', 'type'];
  assert.strictEqual(hasExactKeys({ id: 1, type: 2, data: 3 }, names), false);
  assert.strictEqual(hasExactKeys({ id: 1 }, names), false);
  assert.strictEqual(hasExactKeys({ id: 1, data: 3 }, names), false);
  assert.strictEqual(hasExactKeys({}, names), false);
  assert.strictEqual(hasExactKeys({ id: 1 }, []), false);
  assert.strictEqual(hasExactKeys({ ID: 1, type: 2 }, names), false);
});

test('hasExactKeys: an own __proto__ key is a key', () => {
  const value = JSON.parse('{"__proto__":1}');
  assert.strictEqual(Object.getPrototypeOf(value), Object.prototype);
  assert.strictEqual(hasExactKeys(value, ['__proto__']), true);
  assert.strictEqual(hasExactKeys(value, []), false);
  assert.strictEqual(hasExactKeys({}, ['__proto__']), false);
  const pair = JSON.parse('{"__proto__":1,"id":2}');
  assert.strictEqual(hasExactKeys(pair, ['id']), false);
  assert.strictEqual(hasExactKeys(pair, ['id', '__proto__']), true);
});

test('hasExactKeys: inherited properties do not count', () => {
  assert.strictEqual(hasExactKeys({}, ['toString']), false);
  assert.strictEqual(hasExactKeys({ id: 1 }, ['constructor']), false);
  assert.strictEqual(hasExactKeys({ constructor: 1 }, ['constructor']), true);
  const source = 'Object.prototype.id = 1; ({ type: 2 })';
  const foreign = vm.runInNewContext(source);
  assert.strictEqual(foreign.id, 1);
  assert.strictEqual(hasExactKeys(foreign, ['id']), false);
  assert.strictEqual(hasExactKeys(foreign, ['type', 'id']), false);
  assert.strictEqual(hasExactKeys(foreign, ['type']), true);
  const child = Object.create({ id: 1 });
  child.type = 2;
  assert.strictEqual(hasExactKeys(child, ['type']), false);
});

test('hasExactKeys: ignore symbol and non-enumerable keys', () => {
  const symbol = Symbol('extra');
  const value = { id: 1, [symbol]: 2 };
  Object.defineProperty(value, 'hidden', { value: 3, enumerable: false });
  assert.strictEqual(hasExactKeys(value, ['id']), true);
  assert.strictEqual(hasExactKeys(value, ['id', 'hidden']), false);
  value.type = 4;
  assert.strictEqual(hasExactKeys(value, ['id', 'hidden']), false);
  assert.strictEqual(hasExactKeys(value, ['id', 'type']), true);
});

test('hasExactKeys: getters are not invoked', () => {
  let calls = 0;
  const value = {
    get id() {
      calls++;
      return 1;
    },
  };
  assert.strictEqual(hasExactKeys(value, ['id']), true);
  assert.strictEqual(hasExactKeys(value, ['type']), false);
  assert.strictEqual(calls, 0);
});

test('hasExactKeys: only plain objects', () => {
  class Example {
    id = 1;
  }
  const array = ['a'];
  const values = [null, undefined, 'id', 1, array, new Example(), new Map()];
  for (const value of values) {
    assert.strictEqual(hasExactKeys(value, []), false);
    assert.strictEqual(hasExactKeys(value, ['id']), false);
    assert.strictEqual(hasExactKeys(value, ['0']), false);
  }
  const date = new Date();
  date.id = 1;
  assert.strictEqual(hasExactKeys(date, ['id']), false);
  const foreign = vm.runInNewContext('({ id: 1, type: 2 })');
  assert.strictEqual(hasExactKeys(foreign, ['type', 'id']), true);
  const bare = Object.assign(Object.create(null), { id: 1 });
  assert.strictEqual(hasExactKeys(bare, ['id']), true);
});

test('hasExactKeys: repeated names never hide a missing key', () => {
  const repeated = ['id', 'id'];
  assert.strictEqual(hasExactKeys({ id: 1 }, repeated), false);
  assert.strictEqual(hasExactKeys({ id: 1, extra: 2 }, repeated), true);
  assert.strictEqual(hasExactKeys({ extra: 1, other: 2 }, repeated), false);
  const names = ['id', 'type', 'id'];
  assert.strictEqual(hasExactKeys({ id: 1, type: 2 }, names), false);
  assert.strictEqual(hasExactKeys({ id: 1, a: 2, b: 3 }, names), false);
  assert.strictEqual(hasExactKeys({ id: 1, type: 2, a: 3 }, names), true);
});
