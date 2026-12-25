'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { TokenBucket } = require('..');

const START = 1_700_000_000_000;

test('TokenBucket: starts full', () => {
  const bucket = new TokenBucket({ rate: 5, capacity: 20, now: START });
  assert.equal(bucket.tokens, 20);
  const byRate = new TokenBucket({ rate: 5, now: START });
  assert.equal(byRate.tokens, 5);
  const slow = new TokenBucket({ rate: 0.5, now: START });
  assert.equal(slow.tokens, 1);
  assert.equal(slow.take(1, START), true);
  assert.equal(slow.take(1, START + 1999), false);
  assert.equal(slow.take(1, START + 2000), true);
  const fractional = new TokenBucket({ rate: 0.5, capacity: 0.3, now: START });
  assert.equal(fractional.tokens, 0.3);
});

test('TokenBucket: burst up to capacity, then refusal', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 3, now: START });
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.tokens, 1);
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(1, START), false);
  assert.equal(bucket.take(1, START + 999), false);
  assert.equal(bucket.tokens, 0.999);
  assert.equal(bucket.take(1, START + 1000), true);
  assert.equal(bucket.tokens, 0);
});

test('TokenBucket: refill is proportional to elapsed time', () => {
  const bucket = new TokenBucket({ rate: 4, capacity: 100, now: START });
  assert.equal(bucket.take(100, START), true);
  assert.equal(bucket.take(0, START + 250), true);
  assert.equal(bucket.tokens, 1);
  assert.equal(bucket.take(0, START + 1000), true);
  assert.equal(bucket.tokens, 4);
  assert.equal(bucket.take(0, START + 11000), true);
  assert.equal(bucket.tokens, 44);
  assert.equal(bucket.take(44, START + 11000), true);
  assert.equal(bucket.take(1, START + 11249), false);
  assert.equal(bucket.take(1, START + 11250), true);
});

test('TokenBucket: refill stops at capacity', () => {
  const bucket = new TokenBucket({ rate: 10, capacity: 15, now: START });
  assert.equal(bucket.take(15, START), true);
  assert.equal(bucket.take(0, START + 1400), true);
  assert.equal(bucket.tokens, 14);
  assert.equal(bucket.take(0, START + 1600), true);
  assert.equal(bucket.tokens, 15);
  const year = 365 * 24 * 3600 * 1000;
  assert.equal(bucket.take(16, START + year), false);
  assert.equal(bucket.tokens, 15);
  assert.equal(bucket.take(15, START + year), true);
  assert.equal(bucket.take(1, START + year), false);
  assert.equal(bucket.take(0, Number.MAX_VALUE), true);
  assert.equal(bucket.tokens, 15);
});

test('TokenBucket: fractional refill and cost', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 1, now: START });
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.take(1, START + 250), false);
  assert.equal(bucket.tokens, 0.25);
  assert.equal(bucket.take(0.3, START + 250), false);
  assert.equal(bucket.take(0.25, START + 250), true);
  assert.equal(bucket.tokens, 0);
  const slow = new TokenBucket({ rate: 0.5, capacity: 1, now: START });
  assert.equal(slow.take(1, START), true);
  assert.equal(slow.take(1, START + 1999), false);
  assert.equal(slow.take(1, START + 2000), true);
});

test('TokenBucket: a refused take deducts nothing', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 5, now: START });
  assert.equal(bucket.take(3, START), true);
  for (let i = 0; i < 10; i++) {
    assert.equal(bucket.take(3, START), false);
    assert.equal(bucket.tokens, 2);
  }
  assert.equal(bucket.take(2, START), true);
  assert.equal(bucket.tokens, 0);
});

// Adding 0.03, 0.282 and 0.688 as floats gives less than one token
test('TokenBucket: probes between refills lose nothing', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 1, now: START });
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.take(1, START + 30), false);
  assert.equal(bucket.take(1, START + 312), false);
  assert.equal(bucket.take(1, START + 1000), true);
  assert.equal(bucket.tokens, 0);
  for (let first = 1; first < 999; first++) {
    for (let second = first + 1; second < 1000; second += 13) {
      const probed = new TokenBucket({ rate: 1, capacity: 1, now: START });
      assert.equal(probed.take(1, START), true);
      assert.equal(probed.take(1, START + first), false);
      assert.equal(probed.take(1, START + second), false);
      assert.equal(probed.take(1, START + 1000), true);
    }
  }
});

test('TokenBucket: a steady rate succeeds indefinitely', () => {
  const tight = new TokenBucket({ rate: 10, capacity: 1, now: START });
  const loose = new TokenBucket({ rate: 10, now: START });
  const third = new TokenBucket({ rate: 3, capacity: 1, now: START });
  assert.equal(tight.take(1, START), true);
  assert.equal(third.take(1, START), true);
  for (let i = 1; i <= 10000; i++) {
    const now = START + i * 100;
    assert.equal(tight.take(1, now - 1), false);
    assert.equal(tight.take(1, now), true);
    assert.equal(tight.tokens, 0);
    assert.equal(loose.take(1, now), true);
    assert.equal(loose.tokens, 9);
    assert.equal(third.take(1, START + i * 1000), true);
    assert.equal(third.take(1, START + i * 1000 + 333), false);
  }
});

test('TokenBucket: fractional timestamps keep a steady rate', () => {
  let now = 12345.678;
  const bucket = new TokenBucket({ rate: 10, capacity: 1, now });
  for (let i = 0; i < 10000; i++) {
    assert.equal(bucket.take(1, now), true);
    assert.ok(bucket.tokens >= 0 && bucket.tokens < 1e-9);
    now += 100.125;
  }
});

test('TokenBucket: cost in bytes limits a bitrate', () => {
  const bitrate = 1_000_000;
  const packet = 1250;
  const bucket = new TokenBucket({ rate: bitrate / 8, now: START });
  assert.equal(bucket.tokens, 125000);
  let sent = 0;
  while (bucket.take(packet, START)) sent++;
  assert.equal(sent, 100);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(packet, START + 9), false);
  assert.equal(bucket.tokens, 1125);
  assert.equal(bucket.take(packet, START + 10), true);
  let bytes = 0;
  for (let ms = 11; ms <= 10010; ms++) {
    if (bucket.take(packet, START + ms)) bytes += packet;
  }
  assert.equal(bytes * 8, 10 * bitrate);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(1500, START + 10021), false);
  assert.equal(bucket.take(1500, START + 10022), true);
});

test('TokenBucket: cost above capacity never succeeds', () => {
  const bucket = new TokenBucket({ rate: 100, capacity: 10, now: START });
  assert.equal(bucket.take(10.5, START), false);
  assert.equal(bucket.take(11, START + 60000), false);
  assert.equal(bucket.take(Number.MAX_VALUE, START + 60000), false);
  assert.equal(bucket.tokens, 10);
  assert.equal(bucket.take(10, START + 60000), true);
  assert.equal(bucket.tokens, 0);
});

test('TokenBucket: zero cost always succeeds', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 1, now: START });
  assert.equal(bucket.take(0, START), true);
  assert.equal(bucket.tokens, 1);
  assert.equal(bucket.take(1, START), true);
  assert.equal(bucket.take(0, START), true);
  assert.equal(bucket.take(-0, START), true);
  assert.equal(bucket.tokens, 0);
});

test('TokenBucket: an earlier time adds nothing', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 2, now: START });
  assert.equal(bucket.take(2, START), true);
  assert.equal(bucket.take(1, START - 600), false);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(1, START - 100), false);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(1, START + 400), false);
  assert.equal(bucket.tokens, 0.4);
  assert.equal(bucket.take(1, START + 1000), true);
  assert.equal(bucket.tokens, 0);
});

test('TokenBucket: out-of-order times earn an interval once', () => {
  const bucket = new TokenBucket({ rate: 10, capacity: 10, now: START });
  let granted = 0;
  for (let i = 0; i < 1000; i++) {
    if (bucket.take(1, i % 2 === 0 ? START : START + 100)) granted++;
  }
  assert.equal(granted, 11);
});

test('TokenBucket: a clock that was set back is a new reference', () => {
  const kept = new TokenBucket({ rate: 1, capacity: 2, now: START });
  assert.equal(kept.take(2, START), true);
  assert.equal(kept.take(1, START - 60000), false);
  assert.equal(kept.take(1, START), false);
  assert.equal(kept.tokens, 0);
  const reset = new TokenBucket({ rate: 1, capacity: 2, now: START });
  assert.equal(reset.take(2, START), true);
  assert.equal(reset.take(1, START - 60001), false);
  assert.equal(reset.tokens, 0);
  assert.equal(reset.take(1, START - 59001), true);
  assert.equal(reset.tokens, 0);
  const full = new TokenBucket({ rate: 1, capacity: 2, now: START });
  assert.equal(full.take(1, START - 1_000_000), true);
  assert.equal(full.tokens, 1);
  assert.equal(full.take(2, START - 1_000_000), false);
});

test('TokenBucket: tokens does not read the clock', (t) => {
  t.mock.method(Date, 'now', () => START);
  const bucket = new TokenBucket({ rate: 1000, capacity: 10 });
  assert.equal(bucket.take(10), true);
  Date.now.mock.mockImplementation(() => START + 5);
  assert.equal(bucket.tokens, 0);
  assert.equal(bucket.take(6), false);
  assert.equal(bucket.tokens, 5);
  assert.equal(bucket.take(5), true);
  assert.equal(bucket.take(), false);
  Date.now.mock.mockImplementation(() => START + 6);
  assert.equal(bucket.take(), true);
  assert.equal(bucket.tokens, 0);
});

test('TokenBucket: default clock works without arguments', () => {
  const bucket = new TokenBucket({ rate: 0.001, capacity: 2 });
  assert.equal(bucket.take(), true);
  assert.equal(bucket.take(), true);
  assert.equal(bucket.take(), false);
  assert.ok(bucket.tokens >= 0 && bucket.tokens < 1);
});

test('TokenBucket: invalid options throw TypeError', () => {
  const invalid = [0, -1, Number.NaN, Infinity, -Infinity, '1', null, 1n, {}];
  invalid.push(Symbol('rate'), Object.create(null));
  for (let i = 0; i < invalid.length; i++) {
    const value = invalid[i];
    assert.throws(() => new TokenBucket({ rate: value }), {
      name: 'TypeError',
      message: 'TokenBucket rate must be a positive finite number',
    });
    assert.throws(() => new TokenBucket({ rate: 1, capacity: value }), {
      name: 'TypeError',
      message: 'TokenBucket capacity must be a positive finite number',
    });
  }
  assert.throws(() => new TokenBucket({}), /TokenBucket rate/);
  assert.throws(() => new TokenBucket(), TypeError);
  assert.throws(
    () => new TokenBucket({ rate: 1, capacity: Number.MAX_VALUE }),
    /TokenBucket capacity/,
  );
  const clocks = [Number.NaN, Infinity, -Infinity, '0', null, 1n, {}];
  for (let i = 0; i < clocks.length; i++) {
    const now = clocks[i];
    assert.throws(() => new TokenBucket({ rate: 1, now }), {
      name: 'TypeError',
      message: 'TokenBucket now must be a finite number',
    });
  }
  const bucket = new TokenBucket({ rate: 1, capacity: undefined, now: 0 });
  assert.equal(bucket.tokens, 1);
  assert.equal(new TokenBucket({ rate: 1, now: -5 }).take(1, -5), true);
});

test('TokenBucket: invalid cost or time throws and changes nothing', () => {
  const bucket = new TokenBucket({ rate: 1, capacity: 3, now: START });
  assert.equal(bucket.take(1, START), true);
  const costs = [-1, -0.001, Number.NaN, Infinity, -Infinity, '1', null, 1n];
  for (let i = 0; i < costs.length; i++) {
    assert.throws(() => bucket.take(costs[i], START + 5000), {
      name: 'TypeError',
      message: 'TokenBucket cost must be a nonnegative finite number',
    });
  }
  const clocks = [Number.NaN, Infinity, -Infinity, '0', null, 1n, {}];
  for (let i = 0; i < clocks.length; i++) {
    assert.throws(() => bucket.take(1, clocks[i]), {
      name: 'TypeError',
      message: 'TokenBucket now must be a finite number',
    });
  }
  assert.equal(bucket.tokens, 2);
  assert.equal(bucket.take(2, START), true);
  assert.equal(bucket.take(1, START), false);
});

// Reference model in whole thousandths of a token
const model = (rate, capacity, start) => {
  const limit = BigInt(capacity) * 1000n;
  let level = limit;
  let time = start;
  const take = (cost, now) => {
    const elapsed = now > time ? now - time : 0;
    if (now > time || time - now > 60000) time = now;
    level += BigInt(elapsed) * BigInt(rate);
    if (level > limit) level = limit;
    const need = BigInt(cost) * 1000n;
    if (need > level) return false;
    level -= need;
    return true;
  };
  return { take, tokens: () => Number(level) / 1000 };
};

test('TokenBucket: integer input matches exact arithmetic', () => {
  let seed = 20261224;
  const random = (max) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed % max;
  };
  for (let round = 0; round < 50; round++) {
    const rate = 1 + random(500);
    const capacity = 1 + random(1000);
    let now = START + random(1000);
    const bucket = new TokenBucket({ rate, capacity, now });
    const expected = model(rate, capacity, now);
    for (let step = 0; step < 2000; step++) {
      const jump = random(10) === 0 ? -random(500) : random(300);
      now += random(4) === 0 ? 0 : jump;
      if (random(200) === 0) now -= random(120000);
      const cost = random(8) === 0 ? capacity + random(3) : random(20);
      assert.equal(bucket.take(cost, now), expected.take(cost, now));
      assert.equal(bucket.tokens, expected.tokens());
    }
  }
});

test('TokenBucket: tokens stays within zero and capacity', () => {
  let seed = 42;
  const random = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
  for (let round = 0; round < 50; round++) {
    const rate = 0.001 + random() * 1000;
    const capacity = 0.001 + random() * 100;
    let now = random() * 1e12;
    const bucket = new TokenBucket({ rate, capacity, now });
    for (let step = 0; step < 2000; step++) {
      now += (random() - 0.2) * 500;
      const before = bucket.tokens;
      const cost = random() * capacity * 1.2;
      const taken = bucket.take(cost, now);
      const { tokens } = bucket;
      assert.ok(tokens >= 0 && tokens <= capacity);
      if (cost > capacity) assert.equal(taken, false);
      if (taken) assert.ok(tokens <= capacity - cost + capacity * 1e-9);
      else assert.ok(tokens >= before);
    }
  }
});

// The bundle reads the global crypto object, absent in Node.js 18
const noBundle = parseInt(process.versions.node, 10) < 19;

test('TokenBucket: browser bundle', { skip: noBundle }, async () => {
  const browser = await import('../metautil.mjs');
  const bucket = new browser.TokenBucket({ rate: 2, capacity: 2, now: START });
  assert.equal(bucket.take(2, START), true);
  assert.equal(bucket.take(1, START + 499), false);
  assert.equal(bucket.take(1, START + 500), true);
  assert.equal(bucket.tokens, 0);
  assert.throws(() => new browser.TokenBucket({ rate: 0 }), TypeError);
});
