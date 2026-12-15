'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert');

const { collect } = require('..');

test('Collector: keys', async () => {
  const expectedResult = { key1: 1, key2: 2 };
  const dc = collect(['key1', 'key2']);

  setTimeout(() => {
    dc.set('key1', 1);
  }, 50);

  setTimeout(() => {
    dc.set('key2', 2);
  }, 100);

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: exact', async () => {
  const dc = collect(['key1', 'key2']);

  setTimeout(() => {
    dc.set('wrongKey', 'someVal');
  }, 50);

  await assert.rejects(async () => dc, { message: 'Unexpected key: wrongKey' });
});

test('Collector: not exact', async () => {
  const expectedResult = { key1: 1, wrongKey: 'someVal', key2: 2 };
  const dc = collect(['key1', 'key2'], { exact: false });

  setTimeout(() => {
    dc.set('key1', 1);
  }, 50);

  setTimeout(() => {
    dc.set('wrongKey', 'someVal');
  }, 75);

  setTimeout(() => {
    dc.set('key2', 2);
  }, 100);

  try {
    const result = await dc;
    assert.deepStrictEqual(result, expectedResult);
  } catch (error) {
    assert.ifError(error);
  }
});

test('Collector: set after done is ignored', async () => {
  const dc = collect(['key1'], { exact: false, reassign: true });
  dc.set('key1', 1);
  dc.set('key1', 2);
  dc.set('key2', 2);
  assert.strictEqual(dc.done, true);
  assert.deepStrictEqual(await dc, { key1: 1 });
});

test('Collector: timeout', async () => {
  const dc = collect(['key1'], { timeout: 50 });
  assert.strictEqual(dc.timeout, 50);

  setTimeout(() => {
    dc.set('key1', 1);
    dc.abort();
  }, 100);

  dc.signal.addEventListener('abort', (event) => {
    assert.strictEqual(event.type, 'abort');
    assert(dc.signal.reason instanceof DOMException);
    assert.strictEqual(dc.signal.reason.name, 'TimeoutError');
  });

  await assert.rejects(async () => dc, {
    message: 'The operation was aborted due to timeout',
  });
});

test('Collector: default values', async () => {
  const defaults = { key1: 1 };

  const dc1 = collect(['key1'], { defaults, timeout: 50 });
  const dc2 = collect(['key1'], { defaults: {}, timeout: 50 });
  const dc3 = collect(['key1', 'key2'], { defaults, timeout: 50 });
  dc3.set('key2', 1);

  setTimeout(() => {
    dc1.set('key1', 2);
    dc2.set('key1', 2);
    dc3.set('key1', 2);
  }, 100);

  const result1 = await dc1;
  assert.deepStrictEqual(result1, defaults);
  const result3 = await dc3;
  assert.deepStrictEqual(result3, { ...defaults, key2: 1 });

  await assert.rejects(async () => dc2, {
    message: 'The operation was aborted due to timeout',
  });
});

test('Collector: fail', async () => {
  const dc = collect(['key1']);

  setTimeout(() => {
    dc.fail(new Error('Custom error'));
  }, 50);

  await assert.rejects(async () => dc, { message: 'Custom error' });
});

test('Collector: take', async () => {
  const expectedResult = { key1: 'User: Marcus' };
  const dc = collect(['key1']);

  const fn = (name, callback) => {
    setTimeout(() => {
      callback(null, `User: ${name}`);
    }, 100);
  };
  dc.take('key1', fn, 'Marcus');

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: wait', async () => {
  const expectedResult = { key1: 'User: Marcus' };
  const dc = collect(['key1']);

  const fn = async (name) =>
    new Promise((resolve) => {
      setTimeout(() => resolve(`User: ${name}`), 100);
    });
  dc.wait('key1', fn, 'Marcus');

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: wait for promise', async () => {
  const expectedResult = { key1: 'User: Marcus' };
  const dc = collect(['key1']);

  const promise = new Promise((resolve) => {
    setTimeout(() => resolve('User: Marcus'), 100);
  });
  dc.wait('key1', promise);

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: compose collect', async () => {
  const expectedResult = { key1: { sub1: 11 }, key2: 2, key3: { sub3: 31 } };
  const dc = collect(['key1', 'key2', 'key3']);
  const key1 = collect(['sub1']);
  const key3 = collect(['sub3']);
  dc.collect({ key1, key3 });

  setTimeout(() => {
    key1.set('sub1', 11);
  }, 50);

  setTimeout(() => {
    dc.set('key2', 2);
  }, 100);

  setTimeout(() => {
    key3.set('sub3', 31);
  }, 150);

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: completed before await', async () => {
  const expectedResult = { key1: 1, key2: 2 };
  const dc = collect(['key1', 'key2']);

  dc.set('key1', 1);
  dc.set('key2', 2);

  const result = await dc;
  assert.deepStrictEqual(result, expectedResult);
});

test('Collector: then chain', async () => {
  const dc = collect(['key1', 'key2']);
  dc.set('key1', 1);
  dc.set('key2', 2);
  const result = await dc.then((data) => ({ ...data, key3: 3 }));
  assert.deepStrictEqual(result, { key1: 1, key2: 2, key3: 3 });
});

test('Collector: error in then chain', async () => {
  const dc = collect(['key1', 'key2']);
  dc.set('key1', 1);
  dc.set('key2', 2);
  const chained = dc.then(() => {
    throw new Error('expected error');
  });
  await assert.rejects(chained, { message: 'expected error' });
});

test('Collector: reassign is off', async () => {
  const dc = collect(['key1', 'key2'], { reassign: false });

  dc.set('key1', 1);
  dc.set('key1', 5);
  dc.set('key2', 7);

  await assert.rejects(async () => dc, {
    message: 'Collector reassign mode is off',
  });
});

test('Collector: reassign is on', async () => {
  const dc = collect(['key1', 'key2'], { reassign: true });
  dc.set('key1', 1);
  dc.set('key1', 5);
  dc.set('key2', 7);
  const result = await dc;
  assert.deepStrictEqual(result, { key1: 5, key2: 7 });
});

test('Collector: abort', async () => {
  const dc = collect(['key1', 'key2'], { timeout: 200 });

  setTimeout(() => {
    dc.set('key1', 1);
  }, 50);

  setTimeout(() => {
    dc.abort();
  }, 100);

  dc.signal.addEventListener('abort', (event) => {
    assert.strictEqual(event.type, 'abort');
    assert(dc.signal.reason instanceof DOMException);
    assert.strictEqual(dc.signal.reason.name, 'AbortError');
  });

  await assert.rejects(async () => dc, { message: 'Collector aborted' });
});

test('Collector: validate scheme(valid)', async () => {
  const from = (schema) => (data) => {
    for (const [key, value] of Object.entries(data)) {
      const type = schema[key];
      if (type && typeof value === type) continue;
      throw new Error('Schema validate error');
    }
  };

  const schema = {
    key1: 'number',
    key2: 'number',
  };

  const dc = collect(['key1', 'key2'], { validate: from(schema) });

  dc.set('key1', 1);
  dc.set('key2', 2);

  assert.deepStrictEqual(await dc, { key1: 1, key2: 2 });
});

test('Collector: validate scheme(invalid)', async () => {
  const from = (schema) => (data) => {
    for (const [key, value] of Object.entries(data)) {
      const type = schema[key];
      if (type && typeof value === type) continue;
      throw new Error('Schema validate error');
    }
  };

  const schema = {
    key1: 'number',
    key2: 'string',
  };

  const dc = collect(['key1', 'key2'], { validate: from(schema) });

  dc.set('key1', 1);
  dc.set('key2', 2);

  await assert.rejects(async () => dc, { message: 'Schema validate error' });
});

test('Collector: validate failure aborts signal', async () => {
  const reason = new Error('Invalid data');
  const validate = () => {
    throw reason;
  };
  const dc = collect(['a'], { validate });
  let aborted = 0;
  dc.signal.addEventListener('abort', () => {
    aborted++;
  });
  dc.set('a', 1);
  assert.strictEqual(aborted, 1);
  assert.strictEqual(dc.signal.aborted, true);
  assert.strictEqual(dc.signal.reason, reason);
  await assert.rejects(async () => dc, { message: 'Invalid data' });
});

test('Collector: thrown values are preserved even when nullish', async () => {
  for (const reason of [null, undefined, false, 0]) {
    const dc = collect(['a'], {
      validate() {
        throw reason;
      },
    });
    const pending = dc.then();
    dc.set('a', 1);
    assert.strictEqual(dc.signal.aborted, true);
    const results = await Promise.allSettled([pending, dc]);
    for (const result of results) {
      assert.strictEqual(result.status, 'rejected');
      assert.strictEqual(result.reason, reason);
    }
  }
});

test('Collector: expected keys are a snapshot', async () => {
  const keys = ['a', 'b'];
  const dc = collect(keys);
  keys.pop();
  dc.keys.push('extra');
  dc.set('a', 1);
  assert.strictEqual(dc.done, false);
  dc.set('b', 2);
  assert.deepStrictEqual(await dc, { a: 1, b: 2 });
});

test('Collector: subscribers wait for one validation', async () => {
  let nested;
  let calls = 0;
  const dc = collect(['a'], {
    async validate() {
      calls++;
      nested = dc.then();
      await Promise.resolve();
      throw new Error('Invalid');
    },
  });
  dc.set('a', 1);
  dc.set('a', 2);
  assert.strictEqual(dc.done, false);
  await Promise.all(
    [dc, nested].map(async (value) => {
      await assert.rejects(async () => value, /Invalid/);
    }),
  );
  assert.strictEqual(dc.done, true);
  assert.strictEqual(calls, 1);
});

test('Collector: async validation also applies to empty keys', async () => {
  let validated = false;
  const dc = collect([], {
    async validate() {
      await Promise.resolve();
      validated = true;
    },
  });
  assert.deepStrictEqual(await dc, {});
  assert.strictEqual(validated, true);
});

test('Collector: timeout wins before notifying abort listeners', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const dc = collect(['a'], { timeout: 5 });
  dc.signal.addEventListener('abort', () => dc.set('a', 'late'));
  t.mock.timers.tick(5);
  await assert.rejects(dc.then(), { name: 'TimeoutError' });
  assert.deepStrictEqual(dc.data, {});
});

test('Collector: timeout covers async validation', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const dc = collect(['a'], { timeout: 5, validate: () => Promise.resolve() });
  dc.set('a', 1);
  t.mock.timers.tick(5);
  await assert.rejects(dc.then(), { name: 'TimeoutError' });
  await assert.rejects(dc.then(), (error) => error === dc.signal.reason);
});

test('Collector: abort propagates its reason to all consumers', async () => {
  const dc = collect(['a']);
  const reason = new Error('Stopped');
  dc.abort(reason);
  dc.fail(new Error('Late failure'));
  await assert.rejects(dc.then(), (error) => error === reason);
  assert.strictEqual(dc.signal.reason, reason);
});

test('Collector: a callable then key cannot stall completion', async () => {
  const dc = collect(['then']);
  dc.set('then', () => {});
  await assert.rejects(dc.then(), TypeError);
});

test('Collector: thenables settle once and may throw', async () => {
  const dc = collect(['a', 'b']);
  dc.wait('a', {
    then(resolve, reject) {
      resolve(1);
      reject(new Error('Late'));
    },
  });
  dc.wait('b', Promise.resolve(2));
  assert.deepStrictEqual(await dc, { a: 1, b: 2 });
  const failed = collect(['a']);
  failed.wait('a', {
    get then() {
      throw new Error('Bad source');
    },
  });
  await assert.rejects(failed.then(), /Bad source/);
});

test('Collector: successful validate does not abort signal', async () => {
  const dc = collect(['a'], { validate: () => {} });
  dc.set('a', 1);
  assert.deepStrictEqual(await dc, { a: 1 });
  assert.strictEqual(dc.signal.aborted, false);
});

test('Collector: three simultaneous awaits share completion', async () => {
  const collector = collect(['a']);
  const pending = Promise.all([
    collector.then((data) => data.a),
    collector.then((data) => data.a),
    collector.then((data) => data.a),
  ]);
  collector.set('a', 1);
  assert.deepStrictEqual(await pending, [1, 1, 1]);
});

test('Collector: multiple awaits after completion', async () => {
  const collector = collect(['a']);
  collector.set('a', 1);
  const first = await collector;
  const second = await collector;
  assert.deepStrictEqual(first, { a: 1 });
  assert.deepStrictEqual(second, { a: 1 });
});

test('Collector: three rejection subscribers', async () => {
  const sentinel = new Error('sentinel');
  const collector = collect(['a']);
  const pending = Promise.allSettled([
    collector.then(),
    collector.then(),
    collector.then(),
  ]);
  collector.fail(sentinel);
  const results = await pending;
  assert.strictEqual(results.length, 3);
  for (let i = 0; i < results.length; i++) {
    assert.strictEqual(results[i].status, 'rejected');
    assert.strictEqual(results[i].reason, sentinel);
  }
});

test('Collector: fail before first await', () => {
  const fixture = path.join(__dirname, '../fixtures/collector-fail.js');
  const result = spawnSync(
    process.execPath,
    ['--unhandled-rejections=strict', fixture],
    { encoding: 'utf8' },
  );
  assert.strictEqual(result.status, 0);
  assert.strictEqual(result.stderr, '');
});

test('Collector: undefined expected key completes', async () => {
  const collector = collect(['a', 'b']);
  collector.set('a', undefined);
  assert.strictEqual(collector.count, 1);
  collector.set('b', 1);
  assert.strictEqual(collector.count, 2);
  assert.deepStrictEqual(await collector, { a: undefined, b: 1 });
});

test('Collector: duplicate undefined respects reassign false', async () => {
  const collector = collect(['a', 'b']);
  collector.set('a', undefined);
  collector.set('a', undefined);
  await assert.rejects(async () => collector, {
    message: 'Collector reassign mode is off',
  });
});

test('Collector: empty keys completes immediately', async () => {
  const collector = collect([]);
  assert.strictEqual(collector.done, true);
  assert.deepStrictEqual(await collector, {});
});

test('Collector: duplicate expected names rejected', () => {
  assert.throws(() => collect(['a', 'a']), TypeError);
});

test('Collector: __proto__ is stored as own data', async () => {
  const payload = { polluted: true };
  const collector = collect(['__proto__']);
  collector.set('__proto__', payload);
  const result = await collector;
  const descriptor = Object.getOwnPropertyDescriptor(result, '__proto__');
  assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
  assert.strictEqual(descriptor.value, payload);
  assert.strictEqual({}.polluted, undefined);
});

test('Collector: timeout and completion settle once', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const collector = collect(['a'], { defaults: { a: 1 }, timeout: 10 });
  let settled = 0;
  const pending = collector.then(
    (data) => {
      settled++;
      return data;
    },
    () => {
      settled++;
      return null;
    },
  );
  t.mock.timers.tick(10);
  assert.deepStrictEqual(await pending, { a: 1 });
  t.mock.timers.tick(1000);
  await Promise.resolve();
  assert.strictEqual(settled, 1);
  assert.strictEqual(collector.signal.aborted, false);
  t.mock.timers.reset();
});

test('Collector: finish stops timeout', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const collector = collect(['a'], { timeout: 50 });
  collector.set('a', 1);
  assert.deepStrictEqual(await collector, { a: 1 });
  t.mock.timers.tick(1000);
  assert.strictEqual(collector.signal.aborted, false);
  assert.deepStrictEqual(collector.data, { a: 1 });
  t.mock.timers.reset();
});

test('Collector: defaults work for missing undefined values', async (t) => {
  t.mock.timers.enable(['setTimeout']);
  const collector = collect(['a', 'b'], {
    defaults: { a: 1, b: 2 },
    timeout: 20,
  });
  collector.set('a', undefined);
  t.mock.timers.tick(20);
  assert.deepStrictEqual(await collector, { a: undefined, b: 2 });
  t.mock.timers.reset();
});

test('Collector: public fields remain available', () => {
  const validate = () => {};
  const collector = collect(['a'], { validate, defaults: { a: 0 } });
  collector.reassign = true;
  collector.exact = false;
  assert.strictEqual(collector.reassign, true);
  assert.strictEqual(collector.exact, false);
  assert.deepStrictEqual(collector.keys, ['a']);
  assert.strictEqual(collector.count, 0);
  assert.strictEqual(collector.done, false);
  assert.deepStrictEqual(collector.data, {});
  assert.strictEqual(collector.timeout, 0);
  assert.strictEqual(collector.validate, validate);
  assert.deepStrictEqual(collector.defaults, { a: 0 });
  assert.ok(collector.signal);
});

test('Collector: synchronous throw in wait', async () => {
  const sentinel = new Error('wait threw');
  const collector = collect(['a']);
  collector.wait('a', () => {
    throw sentinel;
  });
  await assert.rejects(
    async () => collector,
    (error) => error === sentinel,
  );
});

test('Collector: thenable from another realm', async () => {
  const collector = collect(['a']);
  const thenable = {
    then(resolve) {
      resolve(3);
    },
  };
  collector.wait('a', thenable);
  assert.deepStrictEqual(await collector, { a: 3 });
});
