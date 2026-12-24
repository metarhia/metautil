'use strict';

const net = require('node:net');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const metautil = require('..');

const { ipToBytes, bytesToIp, isLoopback, ipNetwork } = metautil;

const RANDOM_CASES = 8000;
const HEX_DIGITS = '0123456789abcdefABCDEF';
const OCTETS = ['0', '1', '9', '10', '99', '100', '127', '199', '249', '255'];
const FAMILIES = { 0: 0, 4: 4, 16: 6 };
const JUNK = [':', '::', '.', '%', '/', ' ', 'g', '0', '1', 'f', '00000'];
JUNK.push('256', '[', ']', '1.2.3.4', '-', '+', 'x', '\n', '\u0663', '\uff11');

// Linear congruential generator: the same cases in every run
const createRandom = (seed) => {
  let state = seed;
  return (limit) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % limit;
  };
};

const hex = (bytes) => Buffer.from(bytes).toString('hex');

const nodeText = (address) =>
  new net.SocketAddress({ address, family: 'ipv6' }).address;

const randomOctet = (random) =>
  random(3) === 0 ? String(random(256)) : OCTETS[random(OCTETS.length)];

const randomIpv4 = (random) => {
  const octets = [];
  for (let i = 0; i < 4; i++) octets.push(randomOctet(random));
  return octets.join('.');
};

const randomGroup = (random) => {
  const kind = random(10);
  if (kind < 3) return '0';
  if (kind < 4) return '0000';
  let group = '';
  const digits = 1 + random(4);
  for (let i = 0; i < digits; i++) group += HEX_DIGITS[random(22)];
  return group;
};

const randomGroups = (random, count) => {
  const groups = [];
  for (let i = 0; i < count; i++) groups.push(randomGroup(random));
  return groups;
};

const randomIpv6 = (random) => {
  const isDotted = random(4) === 0;
  const total = isDotted ? 6 : 8;
  const isFull = random(3) === 0;
  const count = isFull ? total : random(total);
  const split = isFull ? count : random(count + 1);
  const head = randomGroups(random, split);
  const tail = randomGroups(random, count - split);
  if (isDotted) tail.push(randomIpv4(random));
  if (isFull) return head.concat(tail).join(':');
  return `${head.join(':')}::${tail.join(':')}`;
};

const mutate = (random, text) => {
  const at = random(text.length + 1);
  const kind = random(4);
  const junk = JUNK[random(JUNK.length)];
  const head = text.slice(0, at);
  if (kind === 0) return head + junk + text.slice(at);
  if (kind === 1) return head + text.slice(at + 1);
  if (kind === 2) return head + junk + text.slice(at + 1);
  return head + text.slice(at, at + 1 + random(3)) + text.slice(at);
};

const randomBytes = (random) => {
  const bytes = new Uint8Array(16);
  const kind = random(8);
  if (kind === 0) bytes.fill(0xff, 10, 12);
  const start = kind < 2 ? 12 : 0;
  for (let i = start; i < 16; i += 2) {
    if (random(2) === 0) continue;
    bytes[i] = random(4) === 0 ? 0 : random(256);
    bytes[i + 1] = random(256);
  }
  return bytes;
};

const spellGroup = (random, value) => {
  const digits = value.toString(16);
  const text = random(2) === 0 ? digits : digits.toUpperCase();
  return text.padStart(1 + random(4), '0');
};

// One of the texts of the address: any case, padding, `::` and dotted tail
const spell = (random, bytes) => {
  const isDotted = random(4) === 0;
  const count = isDotted ? 6 : 8;
  const groups = [];
  const zeros = [];
  for (let i = 0; i < count; i++) {
    const value = bytes[i * 2] * 256 + bytes[i * 2 + 1];
    groups.push(spellGroup(random, value));
    if (value === 0) zeros.push(i);
  }
  const tail = isDotted ? [bytes.subarray(12).join('.')] : [];
  if (zeros.length === 0 || random(3) === 0) {
    return groups.concat(tail).join(':');
  }
  const first = zeros[random(zeros.length)];
  let last = first + 1;
  while (last < count && zeros.includes(last) && random(4) !== 0) last++;
  const head = groups.slice(0, first).join(':');
  return `${head}::${groups.slice(last).concat(tail).join(':')}`;
};

const isCompatible = (bytes) => {
  for (let i = 0; i < 12; i++) {
    if (bytes[i] !== 0) return false;
  }
  return bytes[12] !== 0 || bytes[13] !== 0;
};

test('IP: ipToBytes reads IPv4', () => {
  const cases = [
    ['0.0.0.0', '00000000'],
    ['0.0.0.1', '00000001'],
    ['8.8.8.8', '08080808'],
    ['10.0.0.1', '0a000001'],
    ['127.0.0.1', '7f000001'],
    ['192.168.1.10', 'c0a8010a'],
    ['165.225.133.150', 'a5e18596'],
    ['255.255.255.255', 'ffffffff'],
  ];
  for (const [text, expected] of cases) {
    const bytes = ipToBytes(text);
    assert.equal(bytes instanceof Uint8Array, true, text);
    assert.equal(bytes.length, 4, text);
    assert.equal(hex(bytes), expected, text);
    assert.equal(net.isIPv4(text), true, text);
    assert.equal(metautil.intToIp(metautil.ipToInt(text)), bytesToIp(bytes));
  }
});

test('IP: ipToBytes refuses IPv4 that ipToInt refuses', () => {
  const samples = [
    '',
    '.',
    '...',
    '1',
    '1.2.3',
    '1.2.3.',
    '.1.2.3',
    '1..2.3',
    '1.2.3.4.',
    '1.2.3.4.5',
    '256.1.1.1',
    '1.2.3.256',
    '1.2.3.999',
    '1.2.3.1000',
    '01.2.3.4',
    '1.2.3.04',
    '1.2.3.00',
    '0127.0.0.1',
    '127.1',
    '2130706433',
    '0x7f.0.0.1',
    '1foo.2.3.4',
    '1.2.3.4x',
    '-1.2.3.4',
    '+1.2.3.4',
    '1.2.3. 4',
    ' 1.2.3.4',
    '1.2.3.4 ',
    '1.2.3.4\n',
    '1.2.3.4/24',
    '1.2.3.4:80',
    '1.2.3.\u0664',
    '1e1.2.3.4',
    'a.b.c.d',
    'wrong-string',
  ];
  for (const text of samples) {
    assert.equal(ipToBytes(text), null, JSON.stringify(text));
    assert.equal(Number.isNaN(metautil.ipToInt(text)), true, text);
    assert.equal(net.isIP(text), 0, JSON.stringify(text));
  }
});

test('IP: ipToBytes reads IPv6', () => {
  const cases = [
    ['::', '00000000000000000000000000000000'],
    ['::1', '00000000000000000000000000000001'],
    ['1::', '00010000000000000000000000000000'],
    ['0:0:0:0:0:0:0:1', '00000000000000000000000000000001'],
    ['0000:0000:0000:0000:0000:0000:0000:0001', `${'0'.repeat(31)}1`],
    ['1:2:3:4:5:6:7:8', '00010002000300040005000600070008'],
    ['2001:db8::1', '20010db8000000000000000000000001'],
    ['2001:DB8::A', '20010db800000000000000000000000a'],
    ['2001:0dB8:85a3::8A2e:370:7334', '20010db885a3000000008a2e03707334'],
    ['fe80::1:2:3:4', 'fe800000000000000001000200030004'],
    ['ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 'f'.repeat(32)],
    ['1:2:3:4:5:6:7::', '00010002000300040005000600070000'],
    ['::2:3:4:5:6:7:8', '00000002000300040005000600070008'],
    ['1:2:3::5:6:7:8', '00010002000300000005000600070008'],
    ['1::8', '00010000000000000000000000000008'],
    ['::ffff:192.0.2.1', '00000000000000000000ffffc0000201'],
    ['::FFFF:c000:201', '00000000000000000000ffffc0000201'],
    ['0:0:0:0:0:ffff:192.0.2.1', '00000000000000000000ffffc0000201'],
    ['::192.0.2.1', '000000000000000000000000c0000201'],
    ['64:ff9b::192.0.2.1', '0064ff9b0000000000000000c0000201'],
    ['1:2:3:4:5:6:255.255.255.255', '000100020003000400050006ffffffff'],
    ['1:2:3:4:5::0.0.0.0', '00010002000300040005000000000000'],
    ['1::0.0.0.0', '00010000000000000000000000000000'],
  ];
  for (const [text, expected] of cases) {
    const bytes = ipToBytes(text);
    assert.equal(bytes instanceof Uint8Array, true, text);
    assert.equal(bytes.length, 16, text);
    assert.equal(hex(bytes), expected, text);
    assert.equal(net.isIPv6(text), true, text);
    assert.equal(hex(ipToBytes(nodeText(text))), expected, text);
  }
});

test('IP: ipToBytes refuses malformed IPv6', () => {
  const samples = [
    ':',
    ':::',
    '::::',
    ':1',
    '1:',
    ':1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:',
    ':1:2:3:4:5:6:7:8',
    '1:2:3:4:5:6:7:8:',
    ':::1',
    '1:::',
    '1:::2',
    '1::2::3',
    '::1::',
    '1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4:5:6:7:8::',
    '::1:2:3:4:5:6:7:8',
    '1:2:3:4::5:6:7:8',
    '12345::',
    '::12345',
    '00000::',
    '1:2:3:4:5:6:7:00008',
    '::g',
    '::-1',
    '::+1',
    '::0x1',
    ' ::1',
    '::1 ',
    ': :1',
    '::1\n',
    '\t::1',
    '::1/128',
    '2001:db8::/32',
    '[::1]',
    '[::1]:80',
    '::1]',
    '1:2:3:4:5:6:7:1.2.3.4',
    '1:2:3:4:5:6::1.2.3.4',
    '1:2:3:4:5:1.2.3.4',
    '1:2:3:4:5:6:7:8:1.2.3.4',
    '::1.2.3',
    '::1.2.3.4.5',
    '::1.2.3.256',
    '::01.2.3.4',
    '::1.2.3.04',
    '::1.2.3.4:5',
    '::1.2.3.4::',
    '1.2.3.4::',
    '1.2.3.4:5::',
    '::1.2.3.',
    '::.2.3.4',
    '::1..3.4',
    '::ffff:1.2.3.a',
    '::ffff:0x1.2.3.4',
    '::\uff11',
    '\u0661::',
  ];
  for (const text of samples) {
    assert.equal(ipToBytes(text), null, JSON.stringify(text));
    assert.equal(net.isIP(text), 0, JSON.stringify(text));
  }
});

test('IP: ipToBytes refuses a zone id that node:net accepts', () => {
  const samples = ['::1%lo', 'fe80::1%eth0', 'fe80::1%1', '::ffff:1.2.3.4%a'];
  for (const text of samples) {
    assert.equal(net.isIPv6(text), true, text);
    assert.equal(ipToBytes(text), null, text);
    const address = text.slice(0, text.indexOf('%'));
    assert.equal(bytesToIp(ipToBytes(address)), nodeText(text), text);
  }
  assert.equal(ipToBytes('fe80::1%'), null);
  assert.equal(ipToBytes('%eth0'), null);
});

test('IP: ipToBytes returns null for non-strings', () => {
  const address = [127, 0, 0, 1];
  const text = { toString: () => '127.0.0.1' };
  const samples = [undefined, null, 0, 1, 2130706433, 1n, true, NaN];
  samples.push({}, [], address, text, new String('127.0.0.1'), () => '::1');
  samples.push(Symbol('::1'), new Uint8Array(4), Buffer.from('127.0.0.1'));
  for (const value of samples) assert.equal(ipToBytes(value), null);
  assert.equal(ipToBytes(), null);
});

test('IP: ipToBytes returns a new array for each call', () => {
  const first = ipToBytes('192.0.2.1');
  const second = ipToBytes('192.0.2.1');
  assert.notEqual(first, second);
  first[0] = 10;
  assert.equal(bytesToIp(second), '192.0.2.1');
  assert.deepEqual(ipToBytes('::'), new Uint8Array(16));
});

test('IP: ipToBytes accepts exactly what node:net accepts', () => {
  const random = createRandom(2026);
  const found = { 0: 0, 4: 0, 6: 0 };
  for (let i = 0; i < RANDOM_CASES; i++) {
    let text = random(4) === 0 ? randomIpv4(random) : randomIpv6(random);
    const mutations = random(3);
    for (let j = 0; j < mutations; j++) text = mutate(random, text);
    const expected = text.includes('%') ? 0 : net.isIP(text);
    const bytes = ipToBytes(text);
    const family = FAMILIES[bytes === null ? 0 : bytes.length];
    assert.equal(family, expected, JSON.stringify(text));
    found[family]++;
    if (family === 0) continue;
    assert.equal(family === 4 ? net.isIPv4(text) : net.isIPv6(text), true);
    if (family === 4) {
      assert.equal(hex(bytes), hex(text.split('.').map(Number)), text);
      assert.equal(bytesToIp(bytes), text);
      continue;
    }
    assert.equal(hex(ipToBytes(nodeText(text))), hex(bytes), text);
    assert.equal(hex(ipToBytes(bytesToIp(bytes))), hex(bytes), text);
  }
  assert.equal(found[0] > 500 && found[4] > 500 && found[6] > 500, true);
});

test('IP: ipToBytes restores the bytes from every spelling', () => {
  const random = createRandom(5952);
  for (let i = 0; i < RANDOM_CASES; i++) {
    const bytes = randomBytes(random);
    const text = spell(random, bytes);
    assert.equal(net.isIPv6(text), true, text);
    assert.equal(hex(ipToBytes(text)), hex(bytes), text);
  }
});

test('IP: ipToBytes agrees with net.BlockList on the address', () => {
  const random = createRandom(4291);
  for (let i = 0; i < 300; i++) {
    const bytes = randomBytes(random);
    const text = spell(random, bytes);
    const other = Uint8Array.from(bytes);
    other[15] ^= 1;
    const list = new net.BlockList();
    list.addAddress(bytesToIp(ipToBytes(text)), 'ipv6');
    assert.equal(list.check(text, 'ipv6'), true, text);
    assert.equal(list.check(nodeText(text), 'ipv6'), true, text);
    assert.equal(list.check(bytesToIp(other), 'ipv6'), false, text);
  }
});

test('IP: bytesToIp writes IPv4', () => {
  assert.equal(bytesToIp(new Uint8Array([0, 0, 0, 0])), '0.0.0.0');
  assert.equal(bytesToIp(new Uint8Array([127, 0, 0, 1])), '127.0.0.1');
  assert.equal(bytesToIp(new Uint8Array([192, 168, 1, 10])), '192.168.1.10');
  assert.equal(bytesToIp(Buffer.from('ffffffff', 'hex')), '255.255.255.255');
  const random = createRandom(791);
  for (let i = 0; i < 1000; i++) {
    const int = random(0x1000000) * 256 + random(256);
    const text = metautil.intToIp(int);
    assert.equal(bytesToIp(ipToBytes(text)), text);
    assert.equal(net.isIPv4(bytesToIp(ipToBytes(text))), true);
  }
});

test('IP: bytesToIp writes IPv6 as RFC 5952 requires', () => {
  const cases = [
    ['0:0:0:0:0:0:0:0', '::'],
    ['0:0:0:0:0:0:0:1', '::1'],
    ['1:0:0:0:0:0:0:0', '1::'],
    ['2001:0DB8:0000:0000:0000:0000:0000:0001', '2001:db8::1'],
    ['2001:db8:0:0:1:0:0:1', '2001:db8::1:0:0:1'],
    ['2001:db8:0:1:1:1:1:1', '2001:db8:0:1:1:1:1:1'],
    ['2001:0:0:1:0:0:0:1', '2001:0:0:1::1'],
    ['2001:db8:0:0:0:0:2:1', '2001:db8::2:1'],
    ['1:0:0:2:0:0:0:3', '1:0:0:2::3'],
    ['1:0:0:0:2:0:0:3', '1::2:0:0:3'],
    ['1:0:0:2:0:0:3:4', '1::2:0:0:3:4'],
    ['0:0:1:0:0:1:0:0', '::1:0:0:1:0:0'],
    ['1:0:2:0:3:0:4:0', '1:0:2:0:3:0:4:0'],
    ['0:1:2:3:4:5:6:7', '0:1:2:3:4:5:6:7'],
    ['1:2:3:4:5:6:7:0', '1:2:3:4:5:6:7:0'],
    ['1:2:3:4:5:6:0:0', '1:2:3:4:5:6::'],
    ['0:0:2:3:4:5:6:7', '::2:3:4:5:6:7'],
    ['1:2:3:0:0:6:7:8', '1:2:3::6:7:8'],
    ['00AB:0C:0:0:0:0:0:0', 'ab:c::'],
    ['FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF', `${'ffff:'.repeat(7)}ffff`],
    ['64:ff9b::192.0.2.1', '64:ff9b::c000:201'],
    ['::fffe:1.2.3.4', '::fffe:102:304'],
    ['0:0:0:0:1:ffff:1.2.3.4', '::1:ffff:102:304'],
    ['0:0:0:0:0:0:0:2', '::2'],
  ];
  for (const [text, expected] of cases) {
    const bytes = ipToBytes(text);
    assert.equal(bytesToIp(bytes), expected, text);
    assert.equal(bytesToIp(Buffer.from(bytes)), expected, text);
    assert.equal(nodeText(text), expected, text);
    assert.equal(bytesToIp(ipToBytes(expected)), expected, text);
  }
});

test('IP: bytesToIp writes a mapped address with a dotted tail', () => {
  const cases = [
    ['::ffff:1.2.3.4', '::ffff:1.2.3.4'],
    ['::FFFF:102:304', '::ffff:1.2.3.4'],
    ['0:0:0:0:0:ffff:102:304', '::ffff:1.2.3.4'],
    ['0000:0000:0000:0000:0000:FFFF:7F00:0001', '::ffff:127.0.0.1'],
    ['::ffff:0:0', '::ffff:0.0.0.0'],
    ['0:0:0:0:0:ffff::', '::ffff:0.0.0.0'],
    ['::ffff:ffff:ffff', '::ffff:255.255.255.255'],
  ];
  for (const [text, expected] of cases) {
    const bytes = ipToBytes(text);
    assert.equal(bytesToIp(bytes), expected, text);
    assert.equal(nodeText(text), expected, text);
    assert.equal(bytesToIp(bytes.subarray(12)), expected.slice(7), text);
  }
});

test('IP: bytesToIp keeps IPv4-compatible addresses in hex', () => {
  const cases = [
    ['::1:2', '::1:2', '::0.1.0.2'],
    ['::1.2.3.4', '::102:304', '::1.2.3.4'],
    ['0:0:0:0:0:0:1:0', '::1:0', '::0.1.0.0'],
    ['::192.0.2.1', '::c000:201', '::192.0.2.1'],
  ];
  for (const [text, expected, node] of cases) {
    const bytes = ipToBytes(text);
    assert.equal(bytesToIp(bytes), expected, text);
    assert.equal(nodeText(text), node, text);
    assert.equal(hex(ipToBytes(node)), hex(bytes), text);
  }
});

test('IP: bytesToIp agrees with net.SocketAddress', () => {
  const random = createRandom(4193);
  let compatible = 0;
  for (let i = 0; i < RANDOM_CASES; i++) {
    const bytes = randomBytes(random);
    const text = bytesToIp(bytes);
    const node = nodeText(spell(random, bytes));
    assert.equal(hex(ipToBytes(text)), hex(bytes), text);
    assert.equal(text, text.toLowerCase());
    if (!isCompatible(bytes)) {
      assert.equal(text, node);
      continue;
    }
    compatible++;
    assert.equal(text.includes('.'), false, text);
    assert.equal(node.includes('.'), true, node);
    assert.equal(hex(ipToBytes(node)), hex(bytes), text);
  }
  assert.equal(compatible > 100, true);
});

test('IP: bytesToIp reads only bytes of the given view', () => {
  const buffer = new Uint8Array(24);
  buffer.set(ipToBytes('2001:db8::ffff:c000:201'), 4);
  assert.equal(bytesToIp(buffer.subarray(4, 20)), '2001:db8::ffff:c000:201');
  assert.equal(bytesToIp(buffer.subarray(16, 20)), '192.0.2.1');
  const packet = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
  assert.equal(bytesToIp(packet), '1:203:405:607:809:a0b:c0d:e0f');
  assert.equal(bytesToIp(packet.subarray(0, 4)), '0.1.2.3');
  assert.equal(hex(packet), '000102030405060708090a0b0c0d0e0f');
});

// Impress runs application code in vm contexts: instanceof fails there
test('IP: bytesToIp accepts bytes from another realm', () => {
  const foreign = vm.runInNewContext('new Uint8Array([192, 0, 2, 1])');
  assert.equal(foreign instanceof Uint8Array, false);
  assert.equal(bytesToIp(foreign), '192.0.2.1');
  const loopback = vm.runInNewContext('new Uint8Array(16).fill(1, 15)');
  assert.equal(bytesToIp(loopback), '::1');
});

test('IP: bytesToIp throws on anything but 4 or 16 bytes', () => {
  const error = {
    name: 'TypeError',
    message: 'IP address must be a Uint8Array of 4 or 16 bytes',
  };
  const lengths = [0, 1, 3, 5, 8, 15, 17, 32];
  for (const length of lengths) {
    assert.throws(() => bytesToIp(new Uint8Array(length)), error);
  }
  const address = [127, 0, 0, 1];
  const samples = [undefined, null, 0, 2130706433, '127.0.0.1', '::1'];
  samples.push({}, address, { length: 4 }, new ArrayBuffer(4));
  samples.push(new Uint16Array(8), new Uint32Array(1), new Int8Array(4));
  samples.push(new Uint8ClampedArray(4), new DataView(new ArrayBuffer(4)));
  for (const value of samples) assert.throws(() => bytesToIp(value), error);
  assert.throws(() => bytesToIp(), error);
  assert.throws(() => bytesToIp(ipToBytes('not an address')), error);
});

test('IP: canonical text of every spelling is the same', () => {
  const spellings = [
    '2001:db8::1',
    '2001:DB8::1',
    '2001:0db8::0001',
    '2001:db8:0:0:0:0:0:1',
    '2001:db8:0::0:1',
    '2001:db8::0.0.0.1',
    '2001:0DB8:0000:0000:0000:0000:0000:0001',
  ];
  for (const text of spellings) {
    assert.equal(bytesToIp(ipToBytes(text)), '2001:db8::1', text);
  }
  const random = createRandom(6052);
  for (let i = 0; i < 2000; i++) {
    const bytes = randomBytes(random);
    const expected = bytesToIp(bytes);
    for (let j = 0; j < 4; j++) {
      const text = spell(random, bytes);
      assert.equal(bytesToIp(ipToBytes(text)), expected, text);
    }
  }
});

// The browser module needs Web Crypto, which is not a global in Node.js 18
const NO_WEB_CRYPTO = typeof globalThis.crypto !== 'object';

test('IP: the browser module has the same functions', async (t) => {
  if (NO_WEB_CRYPTO) return void t.skip('Web Crypto is not available');
  const browser = await import('../metautil.mjs');
  const random = createRandom(9110);
  for (let i = 0; i < 500; i++) {
    const bytes = randomBytes(random);
    const text = spell(random, bytes);
    assert.equal(hex(browser.ipToBytes(text)), hex(bytes), text);
    assert.equal(browser.bytesToIp(bytes), bytesToIp(bytes), text);
  }
  assert.equal(browser.ipToBytes('192.0.2.1').join('.'), '192.0.2.1');
  assert.equal(browser.ipToBytes('fe80::1%eth0'), null);
  assert.throws(() => browser.bytesToIp(new Uint8Array(5)), TypeError);
  const hosts = ['localhost', '[::1]', '::ffff:127.0.0.1%lo', '127.1', '::'];
  for (const host of hosts) {
    assert.equal(browser.isLoopback(host), isLoopback(host), host);
  }
  const clients = ['192.0.2.1', '::ffff:192.0.2.1', '2001:DB8::1%1', 'none'];
  for (const client of clients) {
    assert.equal(browser.ipNetwork(client), ipNetwork(client), client);
  }
});

test('IP: isLoopback tells only the listed names and ranges', () => {
  const yes = [
    'localhost',
    'LOCALHOST',
    'app.localhost',
    '127.0.0.1',
    '127.255.255.254',
    '[::1]',
    '::1',
    '0:0:0:0:0:0:0:1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '[::FFFF:127.9.9.9]',
  ];
  const no = [
    '',
    'example.com',
    'localhost.example.com',
    'notlocalhost',
    'localhost.',
    '128.0.0.1',
    '10.0.0.1',
    '127.0.0',
    '127.0.0.1.5',
    '127.0.0.256',
    '127.00.0.1',
    '::2',
    '::',
    '::ffff:128.0.0.1',
    '::ffff:10.0.0.1',
    '1::1',
    ':::1',
    '1:2:3:4:5:6:7:8:9',
    null,
    undefined,
    42,
  ];
  for (const host of yes) assert.equal(isLoopback(host), true, `${host}`);
  for (const host of no) assert.equal(isLoopback(host), false, `${host}`);
});

test('IP: isLoopback reads every spelling of a loopback address', () => {
  const addresses = [
    '::1',
    '0::1',
    '::0:1',
    '0:0::1',
    '::0001',
    '0:0:0:0:0:0:0:1',
    '0000:0000:0000:0000:0000:0000:0000:0001',
    '::0.0.0.1',
    '::ffff:127.0.0.1',
    '::FFFF:127.0.0.1',
    '::ffff:7F00:1',
    '::ffff:7fff:ffff',
    '::ffff:127.255.255.255',
    '0:0:0:0:0:ffff:127.0.0.1',
    '0:0:0:0:0:FFFF:7f00:0001',
    '0000::0:ffff:7f12:3456',
  ];
  for (const address of addresses) {
    assert.equal(isLoopback(address), true, address);
    assert.equal(isLoopback(address.toUpperCase()), true, address);
    assert.equal(isLoopback(`[${address}]`), true, address);
    assert.equal(isLoopback(`${address}%lo`), true, address);
    assert.equal(isLoopback(`[${address}%lo0]`), true, address);
    assert.equal(net.isIPv6(`${address}%lo`), true, address);
  }
  const ipv4 = ['127.0.0.0', '127.0.0.1', '127.1.2.3', '127.255.255.255'];
  for (const address of ipv4) assert.equal(isLoopback(address), true);
});

test('IP: isLoopback is false for the nearest addresses', () => {
  const addresses = [
    '0.0.0.0',
    '126.255.255.255',
    '128.0.0.0',
    '1.0.0.127',
    '192.168.0.1',
    '255.255.255.255',
    '127.1',
    '127',
    '2130706433',
    '0x7f.0.0.1',
    '0177.0.0.1',
    '127.0.0.01',
    '::',
    '::0',
    '::2',
    '::1:0',
    '1::',
    '1::1',
    '::1:1',
    '::127.0.0.1',
    '::7f00:1',
    '::fffe:127.0.0.1',
    '::ffff:126.255.255.255',
    '::ffff:128.0.0.0',
    '::ffff:0.0.0.1',
    '::ffff:0:1',
    '::1:ffff:127.0.0.1',
    '1::ffff:127.0.0.1',
    '64:ff9b::127.0.0.1',
    '2002:7f00:1::',
    'fe80::1',
    'ff02::1',
  ];
  for (const address of addresses) {
    assert.equal(isLoopback(address), false, address);
    assert.equal(isLoopback(`[${address}]`), false, address);
  }
});

test('IP: isLoopback takes brackets only around IPv6', () => {
  const samples = [
    '[localhost]',
    '[app.localhost]',
    '[127.0.0.1]',
    '[]',
    '[',
    ']',
    '[::1',
    '::1]',
    '[[::1]]',
    '[::1]]',
    '[::1]:80',
    '[::1]%lo',
    ' [::1]',
    '[::1] ',
    '[ ::1]',
    '[::1 ]',
    '(::1)',
    '<::1>',
  ];
  for (const host of samples) assert.equal(isLoopback(host), false, host);
  assert.equal(isLoopback('[::1%lo]'), true);
});

test('IP: isLoopback reads a zone id', () => {
  const zones = ['lo', 'lo0', '1', 'eth0.1', 'en-0', 'a:b', 'Loopback', '25lo'];
  for (const zone of zones) {
    const host = `::1%${zone}`;
    assert.equal(net.isIPv6(host), true, host);
    assert.equal(isLoopback(host), true, host);
    assert.equal(isLoopback(`::ffff:127.0.0.1%${zone}`), true, host);
    assert.equal(isLoopback(`::2%${zone}`), false, host);
  }
  // Names that Linux allows for an interface and net.isIPv6 refuses
  for (const zone of ['a_b', '~', 'wlan@1', '\u00e9', 'lo#']) {
    assert.equal(isLoopback(`::1%${zone}`), true, zone);
    assert.equal(isLoopback(`::2%${zone}`), false, zone);
  }
  const wrong = ['', '%', 'lo%x', 'a b', ' ', 'lo ', 'lo\n', '/', 'lo]', '['];
  wrong.push('lo/64', '%lo', 'lo\u00a0');
  for (const zone of wrong) {
    const host = `::1%${zone}`;
    assert.equal(net.isIPv6(host), false, JSON.stringify(host));
    assert.equal(isLoopback(host), false, JSON.stringify(host));
  }
  assert.equal(isLoopback('127.0.0.1%lo'), false);
  assert.equal(isLoopback('localhost%lo'), false);
  assert.equal(isLoopback('%lo'), false);
  assert.equal(isLoopback('%'), false);
});

test('IP: isLoopback accepts only host names under localhost', () => {
  const yes = [
    'localhost',
    'Localhost',
    'LocalHost',
    'a.localhost',
    'A.B.LOCALHOST',
    'my-app.localhost',
    'my_app.localhost',
    '1.localhost',
    'xn--80ak6aa92e.localhost',
    'localhost.localhost',
    'www.example.com.localhost',
  ];
  const no = [
    'localhost.',
    'app.localhost.',
    '.localhost',
    '..localhost',
    'a..localhost',
    'localhost.localdomain',
    'localhost.example.com',
    'localhostx',
    'xlocalhost',
    'local-host',
    'localhos',
    'localhost:80',
    'app.localhost:8000',
    'localhost/',
    'http://localhost',
    'example.com/.localhost',
    'example.com#.localhost',
    'example.com?.localhost',
    'example.com\\.localhost',
    'example.com:80.localhost',
    'user@app.localhost',
    'a b.localhost',
    ' localhost',
    'localhost ',
    'localhost\n',
    '\tlocalhost',
    'local host',
    'loc\u0430lhost',
    'localho\u017ft',
    '\uff4cocalhost',
    'app\u3002localhost',
    '\u00e9.localhost',
    '*.localhost',
  ];
  for (const host of yes) assert.equal(isLoopback(host), true, host);
  for (const host of no) {
    assert.equal(isLoopback(host), false, JSON.stringify(host));
  }
  const long = `${'a.'.repeat(50000)}localhost`;
  assert.equal(isLoopback(long), true);
  assert.equal(isLoopback(`${long}.`), false);
  assert.equal(isLoopback('a'.repeat(100000)), false);
});

test('IP: isLoopback agrees with net.BlockList', () => {
  const loopback = new net.BlockList();
  loopback.addSubnet('127.0.0.0', 8, 'ipv4');
  loopback.addAddress('::1', 'ipv6');
  loopback.addSubnet('::ffff:127.0.0.0', 104, 'ipv6');
  const random = createRandom(1122);
  const first = [126, 127, 128];
  let found = 0;
  for (let i = 0; i < 1500; i++) {
    const kind = random(4);
    const bytes = kind === 0 ? new Uint8Array(16) : randomBytes(random);
    if (kind === 0) bytes[15] = random(3);
    if (kind === 1) bytes[12] = first[random(3)];
    const text = spell(random, bytes);
    const expected = loopback.check(text, 'ipv6');
    assert.equal(isLoopback(text), expected, text);
    assert.equal(isLoopback(`[${text}]`), expected, text);
    assert.equal(isLoopback(bytesToIp(bytes)), expected, text);
    const ipv4 = bytesToIp(bytes.subarray(12));
    assert.equal(isLoopback(ipv4), loopback.check(ipv4, 'ipv4'), ipv4);
    if (expected) found++;
  }
  assert.equal(found > 50, true);
});

test('IP: isLoopback returns false for non-strings', () => {
  const address = [127, 0, 0, 1];
  const text = { toString: () => 'localhost' };
  const samples = [undefined, null, 0, 1, 127, 2130706433, 1n, true, NaN];
  samples.push({}, [], address, text, new String('localhost'), () => '::1');
  samples.push(Symbol('localhost'), ipToBytes('127.0.0.1'), ipToBytes('::1'));
  samples.push(Buffer.from('localhost'), new URL('http://localhost/'));
  for (const value of samples) assert.equal(isLoopback(value), false);
  assert.equal(isLoopback(), false);
});

test('IP: isLoopback reads host names of parsed URLs', () => {
  const cases = [
    ['http://localhost:8000/api', true],
    ['http://APP.LocalHost/', true],
    ['ws://127.0.0.1:8001/', true],
    ['ws://127.1/', true],
    ['https://[::1]:8443/', true],
    ['https://[0:0:0:0:0:0:0:1]/', true],
    ['http://[::ffff:127.0.0.1]/', true],
    ['http://localhost./', false],
    ['http://example.com/.localhost', false],
    ['http://localhost.example.com/', false],
    ['http://localhost@example.com/', false],
    ['http://0.0.0.0/', false],
    ['http://[::]/', false],
    ['https://192.168.1.1/', false],
  ];
  for (const [url, expected] of cases) {
    assert.equal(isLoopback(new URL(url).hostname), expected, url);
  }
});

// The helper of impress, lib/visitor.js: the same networks in another text
const impressNetworkOf = (source) => {
  if (!net.isIPv6(source)) return source;
  const address = nodeText(source);
  if (address.startsWith('::ffff:') && address.includes('.')) {
    return address.slice(7);
  }
  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (groups.length < 4) {
    const end = tail ? tail.split(':') : [];
    while (groups.length + end.length < 8) groups.push('0');
    groups.push(...end);
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
};

// The helper of metaice, lib/addresses.js: it expects the text of a socket
const metaiceAddressGroup = (text) => {
  if (net.isIP(text) !== 6) return text;
  const tail = text.slice(7);
  if (text.startsWith('::ffff:') && net.isIPv4(tail)) return tail;
  return hex(ipToBytes(text).subarray(0, 8));
};

test('IP: ipNetwork keeps IPv4 and unwraps mapped IPv4', () => {
  const cases = [
    ['192.0.2.1', '192.0.2.1'],
    ['0.0.0.0', '0.0.0.0'],
    ['127.0.0.1', '127.0.0.1'],
    ['255.255.255.255', '255.255.255.255'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['::FFFF:192.0.2.1', '192.0.2.1'],
    ['::ffff:c000:201', '192.0.2.1'],
    ['::FFFF:C000:0201', '192.0.2.1'],
    ['0:0:0:0:0:ffff:c000:201', '192.0.2.1'],
    ['0:0:0:0:0:FFFF:192.0.2.1', '192.0.2.1'],
    ['0000:0000:0000:0000:0000:ffff:c000:0201', '192.0.2.1'],
    ['::ffff:1.2.3.4', '1.2.3.4'],
    ['::FFFF:102:304', '1.2.3.4'],
    ['0:0:0:0:0:ffff:102:304', '1.2.3.4'],
    ['::ffff:0:0', '0.0.0.0'],
    ['::ffff:ffff:ffff', '255.255.255.255'],
    ['::ffff:127.0.0.1', '127.0.0.1'],
  ];
  for (const [text, expected] of cases) {
    assert.equal(ipNetwork(text), expected, text);
    assert.equal(ipNetwork(expected), expected, text);
    assert.equal(net.isIPv4(expected), true, text);
  }
});

test('IP: ipNetwork gives the /64 network of IPv6', () => {
  const cases = [
    ['2001:db8:1:2::1', '2001:db8:1:2::/64'],
    ['2001:DB8:1:2:A:B:C:D', '2001:db8:1:2::/64'],
    ['2001:0db8:0001:0002:ffff:ffff:ffff:ffff', '2001:db8:1:2::/64'],
    ['2001:db8:1:2::', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8::/64'],
    ['2001:db8:0:0:1::', '2001:db8::/64'],
    ['2001:db8:0:1::9', '2001:db8:0:1::/64'],
    ['2001:0:0:1::1', '2001:0:0:1::/64'],
    ['2001:0:1:0:1:2:3:4', '2001:0:1::/64'],
    ['1:2:3:4:5:6:7:8', '1:2:3:4::/64'],
    ['1::8', '1::/64'],
    ['0:1::8', '0:1::/64'],
    ['0:0:1::8', '0:0:1::/64'],
    ['0:0:0:1::8', '0:0:0:1::/64'],
    ['::', '::/64'],
    ['::1', '::/64'],
    ['::1:2:3:4', '::/64'],
    ['::192.0.2.1', '::/64'],
    ['::fffe:192.0.2.1', '::/64'],
    ['fe80::1', 'fe80::/64'],
    ['fe80::1:2:3:4', 'fe80::/64'],
    ['ff02::1', 'ff02::/64'],
    ['64:ff9b::192.0.2.1', '64:ff9b::/64'],
    ['1:2:3:4:5:6:192.0.2.1', '1:2:3:4::/64'],
    ['ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 'ffff:ffff:ffff:ffff::/64'],
  ];
  for (const [text, expected] of cases) {
    assert.equal(ipNetwork(text), expected, text);
    assert.equal(ipNetwork(text.toUpperCase()), expected, text);
    const prefix = expected.slice(0, -3);
    assert.equal(expected.endsWith('/64'), true, text);
    assert.equal(nodeText(prefix), prefix, text);
    assert.equal(ipNetwork(prefix), expected, text);
  }
});

test('IP: ipNetwork drops a zone id', () => {
  assert.equal(ipNetwork('fe80::1%eth0'), 'fe80::/64');
  assert.equal(ipNetwork('fe80::1%1'), 'fe80::/64');
  assert.equal(ipNetwork('FE80::A:B%en-0.1'), 'fe80::/64');
  assert.equal(ipNetwork('::1%lo'), '::/64');
  assert.equal(ipNetwork('::ffff:192.0.2.1%lo'), '192.0.2.1');
  assert.equal(ipNetwork('fe80::1%eth0'), ipNetwork('fe80::2%eth1'));
  assert.equal(ipNetwork('fe80::42:1%docker_gwbridge'), 'fe80::/64');
  assert.equal(ipNetwork('fe80::42:2%docker_gwbridge'), 'fe80::/64');
});

test('IP: ipNetwork returns anything but an address unchanged', () => {
  const samples = [
    '',
    'none',
    'unknown',
    'localhost',
    'example.com',
    '/run/app.sock',
    '\\\\.\\pipe\\app',
    '[::1]',
    '[2001:db8::1]:443',
    '192.0.2.1:8000',
    '192.0.2.1%eth0',
    '192.0.2',
    '192.0.2.01',
    '192.0.2.256',
    '2001:db8::1/64',
    '2001:db8:1:2::/64',
    '2001:db8::1::',
    '2001:db8::g',
    '1:2:3:4:5:6:7',
    '::ffff:192.0.2.256',
    ' 2001:db8::1',
    '2001:db8::1 ',
    'fe80::1%',
    'fe80::1%a b',
    'fe80::1%eth0/64',
    'fe80::1%[eth0]',
    'fe80::g%a_b',
    'fe80::1%eth0%1',
    '%eth0',
  ];
  for (const text of samples) {
    assert.equal(ipNetwork(text), text, JSON.stringify(text));
    assert.equal(net.isIP(text), 0, JSON.stringify(text));
  }
  const key = {};
  const values = [undefined, null, 0, 42, NaN, true, key, Symbol.iterator];
  for (const value of values) assert.equal(ipNetwork(value), value);
  assert.equal(ipNetwork(), undefined);
});

test('IP: ipNetwork groups connections as metaice does', () => {
  assert.equal(ipNetwork('192.0.2.1'), '192.0.2.1');
  assert.equal(ipNetwork('::ffff:192.0.2.1'), '192.0.2.1');
  assert.notEqual(ipNetwork('::ffff:192.0.2.2'), '192.0.2.1');
  const group = ipNetwork('2001:db8:1:2::1');
  assert.equal(group, '2001:db8:1:2::/64');
  assert.equal(ipNetwork('2001:db8:1:2:ffff:ffff:ffff:ffff'), group);
  assert.equal(ipNetwork('2001:DB8:1:2::9'), group);
  assert.notEqual(ipNetwork('2001:db8:1:3::1'), group);
  assert.equal(metaiceAddressGroup('2001:db8:1:2::1'), '20010db800010002');
  assert.equal(metaiceAddressGroup('::ffff:c000:201'), '0000000000000000');
  assert.equal(ipNetwork('::ffff:c000:201'), '192.0.2.1');
});

test('IP: ipNetwork names visitors as impress does', () => {
  const held = ipNetwork('2001:0DB8:0000:1:2:3:4:5');
  assert.equal(held, '2001:db8:0:1::/64');
  assert.equal(ipNetwork('2001:db8:0:1::9'), held);
  assert.equal(ipNetwork('2001:db8::1:0:0:0:1'), held);
  assert.notEqual(ipNetwork('2001:db8:0:2::9'), held);
  assert.equal(ipNetwork('::ffff:192.0.2.1'), ipNetwork('192.0.2.1'));
  assert.equal(ipNetwork('0:0:0:0:0:FFFF:c000:201'), ipNetwork('192.0.2.1'));
  assert.notEqual(ipNetwork('::ffff:192.0.2.2'), ipNetwork('192.0.2.1'));
  assert.equal(ipNetwork('::192.0.2.1'), ipNetwork('::1'));
  assert.equal(impressNetworkOf('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipNetwork('2001:db8::1'), '2001:db8::/64');
  assert.equal(impressNetworkOf('::1'), '0:0:0:0::/64');
  assert.equal(ipNetwork('::1'), '::/64');
});

test('IP: ipNetwork has one key for each /64 and each spelling', () => {
  const random = createRandom(4632);
  const keys = new Map();
  for (let i = 0; i < 2500; i++) {
    const bytes = randomBytes(random);
    const text = spell(random, bytes);
    const key = ipNetwork(text);
    assert.equal(ipNetwork(spell(random, bytes)), key, text);
    assert.equal(ipNetwork(bytesToIp(bytes)), key, text);
    const isMapped = bytesToIp(bytes).includes('.');
    const size = isMapped ? 16 : 8;
    const network = hex(bytes.subarray(isMapped ? 12 : 0, size));
    assert.equal(keys.get(key) ?? network, network, text);
    keys.set(key, network);
    if (isMapped) {
      assert.equal(key, bytes.subarray(12).join('.'), text);
      assert.equal(key, impressNetworkOf(text), text);
      assert.equal(key, metaiceAddressGroup(nodeText(text)), text);
      continue;
    }
    const prefix = key.slice(0, -3);
    assert.equal(key, `${prefix}/64`, text);
    assert.equal(nodeText(prefix), prefix, text);
    assert.equal(hex(ipToBytes(prefix)), network.padEnd(32, '0'), text);
    const impress = impressNetworkOf(text).slice(0, -3);
    assert.equal(hex(ipToBytes(impress)), hex(ipToBytes(prefix)), text);
    assert.equal(metaiceAddressGroup(nodeText(text)), network, text);
    const host = Uint8Array.from(bytes);
    host[8 + random(8)] ^= 1 << random(8);
    assert.equal(ipNetwork(spell(random, host)), key, text);
    const other = Uint8Array.from(bytes);
    other[random(8)] ^= 1 << random(8);
    assert.notEqual(ipNetwork(bytesToIp(other)), key, text);
  }
  assert.equal(new Set(keys.values()).size, keys.size);
  assert.equal(keys.size > 1000, true);
});

test('IP: ipNetwork masks as net.BlockList does', () => {
  const random = createRandom(4007);
  for (let i = 0; i < 400; i++) {
    const bytes = randomBytes(random);
    if (bytesToIp(bytes).includes('.')) continue;
    const text = spell(random, bytes);
    const key = ipNetwork(text);
    const list = new net.BlockList();
    list.addSubnet(key.slice(0, -3), 64, 'ipv6');
    assert.equal(list.check(text, 'ipv6'), true, text);
    const host = Uint8Array.from(bytes);
    for (let j = 8; j < 16; j++) host[j] = random(256);
    const neighbour = bytesToIp(host);
    assert.equal(list.check(neighbour, 'ipv6'), true, text);
    assert.equal(ipNetwork(neighbour), key, text);
    const other = Uint8Array.from(bytes);
    other[random(8)] ^= 1 << random(8);
    const stranger = bytesToIp(other);
    assert.equal(list.check(stranger, 'ipv6'), false, text);
    assert.notEqual(ipNetwork(stranger), key, text);
  }
});
