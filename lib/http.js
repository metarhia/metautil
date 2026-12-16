'use strict';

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
    if (items[i].trim() === '') continue;
    const pair = split(items[i], '=');
    values.push([pair[0].trim(), pair[1].trim()]);
  }
  return Object.fromEntries(values);
};

const parseRange = (range) => {
  if (range?.includes('=') !== true) return {};
  const bytes = range.split('=').pop();
  if (bytes === '' || !range.includes('-')) return {};
  const bounds = bytes.split('-');
  const start = parseInt(bounds[0], 10);
  const end = parseInt(bounds[1], 10);
  if (Number.isNaN(start)) return Number.isNaN(end) ? {} : { tail: end };
  return Number.isNaN(end) ? { start } : { start, end };
};

module.exports = { parseHost, parseParams, parseCookies, parseRange };
