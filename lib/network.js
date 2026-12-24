'use strict';

const { ipToBytes } = require('./ip.js');

const MAX_BODY_SIZE = 10 * 1024 * 1024;

const receiveBody = async (stream, limit = MAX_BODY_SIZE) => {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new TypeError('Body size limit must be a non-negative safe integer');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('Body size limit exceeded');
    chunks.push(chunk);
  }
  if (chunks.length === 1) return chunks[0];
  return Buffer.concat(chunks, size);
};

const IPV4_OCTETS = 4;

const ipToInt = (ip) => {
  const bytes = ipToBytes(ip);
  if (bytes === null || bytes.length !== IPV4_OCTETS) return Number.NaN;
  let res = 0;
  for (let i = 0; i < IPV4_OCTETS; i++) res = res * 256 + bytes[i];
  return res;
};

const MAX_32_BIT = 0xffffffff;

const intToIp = (int) => {
  if (!Number.isInteger(int) || int < 0 || int > MAX_32_BIT) {
    throw new Error('Invalid integer for IPv4 address');
  }
  const octets = new Array(IPV4_OCTETS);
  for (let i = 0; i < IPV4_OCTETS; i++) {
    const shift = 8 * (IPV4_OCTETS - 1 - i);
    octets[i] = (int >>> shift) & 0xff;
  }
  return octets.join('.');
};

const httpApiCall = async (url, { method = 'POST', headers = {}, body }) => {
  const mimeType = 'application/json';
  const custom = { ...headers, 'Content-Type': mimeType };
  const options = { method, body, headers: custom };
  const res = await fetch(url, options);
  if (res.ok) return res.json();
  await res.body.cancel();
  const dest = `for ${method} ${url}`;
  throw new Error(`HTTP status code ${String(res.status)} ${dest}`);
};

module.exports = {
  receiveBody,
  ipToInt,
  intToIp,
  httpApiCall,
};
