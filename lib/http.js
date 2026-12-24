'use strict';

const { isIntegerInRange } = require('./numbers.js');
const { split } = require('./strings.js');

const parseHost = (host) => {
  if (host === undefined || host === '') return 'no-host-name-in-http-headers';
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    if (end === -1) return host;
    return host.substring(1, end);
  }
  const portOffset = host.indexOf(':');
  if (portOffset > -1) return host.substring(0, portOffset);
  return host;
};

const parseParams = (params) => {
  const searchParams = new URLSearchParams(params);
  return Object.fromEntries(searchParams);
};

const parseCookies = (cookie) => {
  const values = [];
  const items = cookie.split(';');
  for (let i = 0; i < items.length; i++) {
    const pair = split(items[i], '=');
    values.push([pair[0].trim(), pair[1].trim()]);
  }
  return Object.fromEntries(values);
};

// A single range of the only unit that RFC 9110 defines for bytes
const BYTE_RANGE = /^bytes=(\d*)-(\d*)$/i;

const parseRange = (range) => {
  if (typeof range !== 'string') return {};
  const match = BYTE_RANGE.exec(range);
  if (match === null) return {};
  const [, first, last] = match;
  if (first === '') return last === '' ? {} : { tail: Number(last) };
  const start = Number(first);
  return last === '' ? { start } : { start, end: Number(last) };
};

// Clients send huge bounds for "up to the end", and they are clamped, so
// neither the lost precision nor Infinity matters
const isBound = (value) =>
  value === Infinity || (Number.isInteger(value) && value >= 0);

// Inclusive positions of the bytes that a parsed range selects, null when
// the resource has no such bytes or the range has no bounds
const resolveRange = (range, size) => {
  if (typeof range !== 'object' || range === null) return null;
  if (!isIntegerInRange(size, 1)) return null;
  const { start, end, tail } = range;
  const last = size - 1;
  if (tail !== undefined) {
    if (start !== undefined || end !== undefined) return null;
    if (!isBound(tail) || tail === 0) return null;
    return { start: Math.max(0, size - tail), end: last };
  }
  if (!isIntegerInRange(start, 0, last)) return null;
  if (end === undefined) return { start, end: last };
  if (!isBound(end) || end < start) return null;
  return { start, end: Math.min(end, last) };
};

module.exports = {
  parseHost,
  parseParams,
  parseCookies,
  parseRange,
  resolveRange,
};
