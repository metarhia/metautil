'use strict';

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
    const item = items[i];
    const eq = item.indexOf('=');
    const key = (eq === -1 ? item : item.slice(0, eq)).trim();
    const val = (eq === -1 ? '' : item.slice(eq + 1)).trim();
    values.push([key, val]);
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
