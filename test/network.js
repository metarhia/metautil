'use strict';

const http = require('node:http');
const { once } = require('node:events');
const { Readable } = require('node:stream');
const test = require('node:test');
const assert = require('node:assert');

const metatests = require('metatests');
const metautil = require('..');

// Live tests call third-party APIs and are skipped by default:
// METAUTIL_LIVE_TESTS=1 OPENEXCHANGERATES_API_KEY=<key> npm test
const LIVE = process.env.METAUTIL_LIVE_TESTS === '1';
const RATES_API_KEY = process.env.OPENEXCHANGERATES_API_KEY ?? '';
const RATES_PATH = '/api/latest.json?app_id=';
const RATES_API_URL = `https://openexchangerates.org${RATES_PATH}${RATES_API_KEY}`;
const MATH_API_URL = 'https://api.mathjs.org/v4';

const liveSkip = (...requirements) => {
  if (!LIVE) return 'set METAUTIL_LIVE_TESTS=1 to call third-party APIs';
  const missing = requirements.filter((name) => !process.env[name]);
  return missing.length > 0 ? `set ${missing.join(', ')}` : false;
};

const startServer = async (onRequest) => {
  const server = http.createServer(onRequest);
  server.listen(0);
  await once(server, 'listening');
  const url = `http://localhost:${server.address().port}`;
  return { server, url };
};

test('Network: receiveBody single chunk', async () => {
  const chunk = Buffer.from('{ "a": 5 }');
  const data = await metautil.receiveBody(Readable.from([chunk]));
  assert.strictEqual(data, chunk);
  assert.strictEqual(data.toString(), '{ "a": 5 }');
});

test('Network: receiveBody multiple chunks', async () => {
  const chunks = [Buffer.from('hello'), Buffer.from(' '), Buffer.from('world')];
  const data = await metautil.receiveBody(Readable.from(chunks));
  assert.ok(Buffer.isBuffer(data));
  assert.strictEqual(data.toString(), 'hello world');
});

test('Network: receiveBody empty', async () => {
  const data = await metautil.receiveBody(Readable.from([]));
  assert.deepStrictEqual(data, Buffer.alloc(0));
});

test('Network: receiveBody exact limit', async () => {
  const chunk = Buffer.alloc(10, 1);
  const data = await metautil.receiveBody(Readable.from([chunk]), 10);
  assert.strictEqual(data.length, 10);
});

test('Network: receiveBody exceeds limit', async () => {
  const stream = Readable.from([Buffer.alloc(5), Buffer.alloc(6)]);
  await assert.rejects(metautil.receiveBody(stream, 10), {
    message: 'Body size limit exceeded',
  });
});

test('Network: receiveBody zero limit', async () => {
  const empty = await metautil.receiveBody(Readable.from([]), 0);
  assert.deepStrictEqual(empty, Buffer.alloc(0));
  await assert.rejects(
    metautil.receiveBody(Readable.from([Buffer.from('x')]), 0),
    { message: 'Body size limit exceeded' },
  );
});

test('Network: receiveBody exceeds default limit', async () => {
  const overDefault = 10 * 1024 * 1024 + 1;
  const stream = Readable.from([Buffer.alloc(overDefault)]);
  await assert.rejects(metautil.receiveBody(stream), {
    message: 'Body size limit exceeded',
  });
});

test('Network: receiveBody invalid limit', async () => {
  const limits = [-1, 1.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];
  for (const limit of limits) {
    await assert.rejects(
      metautil.receiveBody(Readable.from([]), limit),
      (error) => {
        assert.ok(error instanceof TypeError);
        assert.strictEqual(
          error.message,
          'Body size limit must be a non-negative safe integer',
        );
        return true;
      },
    );
  }
});

metatests.case(
  'Network utilities',
  { metautil },
  {
    'metautil.ipToInt': [
      ['0.0.0.0', 0],
      ['0.0.0.1', 1],
      ['0.0.1.0', 0x0000100],
      ['0.1.0.0', 0x0010000],
      ['1.0.0.0', 0x1000000],
      ['8.8.8.8', 0x08080808],
      ['10.0.0.1', 0x0a000001],
      ['127.0.0.1', 0x7f000001],
      ['192.168.1.10', 0xc0a8010a],
      ['165.225.133.150', 0xa5e18596],
      ['0.0.0.255', 0x000000ff],
      ['0.0.255.0', 0x0000ff00],
      ['0.255.0.0', 0x00ff0000],
      ['255.0.0.0', 0xff000000],
      ['255.255.255.255', 0xffffffff],
      ['wrong-string', Number.NaN],
      ['', Number.NaN],
      [undefined, Number.NaN],
    ],
    'metautil.intToIp': [
      [0, '0.0.0.0'],
      [1, '0.0.0.1'],
      [0x00000100, '0.0.1.0'],
      [0x00010000, '0.1.0.0'],
      [0x01000000, '1.0.0.0'],
      [0x08080808, '8.8.8.8'],
      [0x0a000001, '10.0.0.1'],
      [0x7f000001, '127.0.0.1'],
      [0xc0a8010a, '192.168.1.10'],
      [0xa5e18596, '165.225.133.150'],
      [0x000000ff, '0.0.0.255'],
      [0x0000ff00, '0.0.255.0'],
      [0x00ff0000, '0.255.0.0'],
      [0xff000000, '255.0.0.0'],
      [0xffffffff, '255.255.255.255'],
    ],
  },
);

test('Network: httpApiCall (default method is POST)', async () => {
  const body = '{"expr":"2+3*sqrt(4)"}';
  const { server, url } = await startServer(async (req, res) => {
    let received = '';
    for await (const chunk of req) received += chunk;
    assert.strictEqual(req.method, 'POST');
    assert.strictEqual(received, body);
    res.end('{"result":"8","error":null}');
  });
  try {
    const res = await metautil.httpApiCall(url, { body });
    assert.deepStrictEqual(res, { result: '8', error: null });
  } finally {
    server.close();
  }
});

test('Network: httpApiCall (error status)', async () => {
  const { server, url } = await startServer((req, res) => {
    res.statusCode = 429;
    res.end('{"error":true,"message":"too_many_requests"}');
  });
  try {
    await assert.rejects(metautil.httpApiCall(url, { method: 'GET' }), {
      message: `HTTP status code 429 for GET ${url}`,
    });
  } finally {
    server.close();
  }
});

test(
  'Network: httpApiCall live (openexchangerates.org)',
  { skip: liveSkip('OPENEXCHANGERATES_API_KEY') },
  async () => {
    const res = await metautil.httpApiCall(RATES_API_URL, { method: 'GET' });
    assert.strictEqual(typeof res.timestamp, 'number');
    assert.strictEqual(res.base, 'USD');
    assert.strictEqual(typeof res.rates['UAH'], 'number');
  },
);

test(
  'Network: httpApiCall live (api.mathjs.org)',
  { skip: liveSkip() },
  async () => {
    const body = '{"expr":"2+3*sqrt(4)","precision":3}';
    const res = await metautil.httpApiCall(MATH_API_URL, { body });
    assert.deepStrictEqual(res, { result: '8', error: null });
  },
);

test('Network: httpApiCall (POST)', async () => {
  const expectedBody = '{"key":"value"}';
  const expectedLength = Buffer.byteLength(expectedBody).toString();

  const server = http.createServer();

  server.on('request', async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;

    assert.strictEqual(body, expectedBody);
    assert.strictEqual(req.headers['content-length'], expectedLength);
    assert.strictEqual(req.headers['content-type'], 'application/json');
    assert.strictEqual(req.headers['custom-header'], 'custom-value');
    assert.strictEqual(req.method, 'POST');

    res.end('{"key":"value"}');
  });

  server.listen(0);

  await once(server, 'listening');

  const url = `http://localhost:${server.address().port}`;
  const headers = { 'Custom-Header': 'custom-value' };
  const body = '{"key":"value"}';
  const method = 'POST';

  try {
    const res = await metautil.httpApiCall(url, { method, headers, body });
    assert.deepStrictEqual(res, { key: 'value' });
  } catch (err) {
    assert.ifError(err);
  }

  server.close();
});

test('Network: httpApiCall (POST without body)', async () => {
  const server = http.createServer();

  server.on('request', async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;

    assert.strictEqual(req.headers['content-length'], '0');
    assert.strictEqual(req.headers['content-type'], 'application/json');
    assert.strictEqual(req.headers['custom-header'], 'custom-value');
    assert.strictEqual(req.method, 'POST');
    assert.strictEqual(body, '');

    res.end('{"key":"value"}');
  });

  server.listen(0);

  await once(server, 'listening');

  const url = `http://localhost:${server.address().port}`;
  const headers = { 'Custom-Header': 'custom-value' };

  try {
    const res = await metautil.httpApiCall(url, { method: 'POST', headers });
    assert.deepStrictEqual(res, { key: 'value' });
  } catch (err) {
    assert.ifError(err);
  }

  server.close();
});

test('Network: httpApiCall (GET)', async () => {
  const server = http.createServer();

  server.on('request', (req, res) => {
    assert.strictEqual(req.headers['content-length'], undefined);
    assert.strictEqual(req.headers['content-type'], 'application/json');
    assert.strictEqual(req.headers['custom-header'], 'custom-value');
    assert.strictEqual(req.method, 'GET');

    res.end('{"key":"value"}');
  });

  server.listen(0);

  await once(server, 'listening');

  const url = `http://localhost:${server.address().port}`;
  const headers = { 'Custom-Header': 'custom-value' };

  try {
    const res = await metautil.httpApiCall(url, { method: 'GET', headers });
    assert.deepStrictEqual(res, { key: 'value' });
  } catch (err) {
    assert.ifError(err);
  }

  server.close();
});

test('Network: ipToInt rejects noncanonical octets', () => {
  const samples = [
    '256.1.1.1',
    '1.2.3.999',
    '1foo.2.3.4',
    '1.2.3.4x',
    '-1.2.3.4',
    '1.2.3',
    '01.2.3.4',
    '1.2.3. 4',
  ];
  for (let i = 0; i < samples.length; i++) {
    assert.strictEqual(Number.isNaN(metautil.ipToInt(samples[i])), true);
  }
});

test('Network: ipToInt/intToIp roundtrip', () => {
  const values = [0, 1, 0x7f000001, 0xc0a80101, 0xffffffff];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    assert.strictEqual(metautil.ipToInt(metautil.intToIp(value)), value);
  }
});
