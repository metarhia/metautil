'use strict';

const { toBytes } = require('./bytes.js');

const IPV4_BYTES = 4;
const IPV6_BYTES = 16;
const IPV6_GROUPS = 8;
const IPV4_TAIL = IPV6_BYTES - IPV4_BYTES;
const MAPPED_ZEROS = 10;
const LOOPBACK_NET = 127;
const NETWORK_BITS = 64;
const NETWORK_BYTES = NETWORK_BITS / 8;
const GROUP_DIGITS = 4;
const CHAR_DOT = 46;
const CHAR_ZERO = 48;
const CHAR_NINE = 57;
const CHAR_COLON = 58;
const CHAR_LOWER_A = 97;
const CHAR_LOWER_F = 102;
const LOWER_CASE_BIT = 0x20;
const ZONE_ID = /^[^\s%/[\]]+$/;
const LOCAL_NAME = /^(?:[0-9a-z_-]+\.)*localhost$/i;

// Four decimal octets from `start` to the end of the text, no leading zeros
const readIpv4 = (text, start, bytes, offset) => {
  const end = offset + IPV4_BYTES;
  let index = offset;
  let value = 0;
  let digits = 0;
  for (let i = start; i <= text.length; i++) {
    const code = i < text.length ? text.charCodeAt(i) : CHAR_DOT;
    if (code === CHAR_DOT) {
      if (digits === 0 || index === end) return false;
      bytes[index++] = value;
      value = 0;
      digits = 0;
      continue;
    }
    if (code < CHAR_ZERO || code > CHAR_NINE) return false;
    if (digits > 0 && value === 0) return false;
    value = value * 10 + code - CHAR_ZERO;
    if (value > 255) return false;
    digits++;
  }
  return index === end;
};

const hexValue = (code) => {
  if (code >= CHAR_ZERO && code <= CHAR_NINE) return code - CHAR_ZERO;
  const lower = code | LOWER_CASE_BIT;
  if (lower < CHAR_LOWER_A || lower > CHAR_LOWER_F) return -1;
  return lower - CHAR_LOWER_A + 10;
};

const readIpv6 = (text) => {
  const bytes = new Uint8Array(IPV6_BYTES);
  const { length } = text;
  let size = 0;
  let gap = -1;
  let i = 0;
  if (text.charCodeAt(0) === CHAR_COLON) {
    if (text.charCodeAt(1) !== CHAR_COLON) return null;
    gap = 0;
    i = 2;
  }
  while (i < length) {
    if (size === IPV6_BYTES) return null;
    const start = i;
    let value = 0;
    let digit = hexValue(text.charCodeAt(i));
    while (digit !== -1) {
      if (i - start === GROUP_DIGITS) return null;
      value = value * 16 + digit;
      digit = hexValue(text.charCodeAt(++i));
    }
    const code = text.charCodeAt(i);
    if (code === CHAR_DOT) {
      if (size > IPV4_TAIL) return null;
      if (!readIpv4(text, start, bytes, size)) return null;
      size += IPV4_BYTES;
      break;
    }
    if (i === start) return null;
    bytes[size++] = value >> 8;
    bytes[size++] = value & 0xff;
    if (i === length) break;
    if (code !== CHAR_COLON || ++i === length) return null;
    if (text.charCodeAt(i) !== CHAR_COLON) continue;
    if (gap !== -1) return null;
    gap = size;
    i++;
  }
  if (gap === -1) return size === IPV6_BYTES ? bytes : null;
  // A double colon stands for at least one group
  if (size > IPV6_BYTES - 2) return null;
  const tail = IPV6_BYTES - (size - gap);
  bytes.copyWithin(tail, gap, size);
  bytes.fill(0, gap, tail);
  return bytes;
};

const ipToBytes = (ip) => {
  if (typeof ip !== 'string') return null;
  if (ip.includes(':')) return readIpv6(ip);
  const bytes = new Uint8Array(IPV4_BYTES);
  return readIpv4(ip, 0, bytes, 0) ? bytes : null;
};

const isMapped = (bytes) => {
  for (let i = 0; i < MAPPED_ZEROS; i++) {
    if (bytes[i] !== 0) return false;
  }
  return bytes[MAPPED_ZEROS] === 0xff && bytes[MAPPED_ZEROS + 1] === 0xff;
};

const writeIpv4 = (bytes, offset) => {
  const high = `${bytes[offset]}.${bytes[offset + 1]}`;
  return `${high}.${bytes[offset + 2]}.${bytes[offset + 3]}`;
};

// RFC 5952: the leftmost longest run of two or more zero groups becomes `::`
const writeIpv6 = (bytes) => {
  const count = isMapped(bytes) ? IPV6_GROUPS - 2 : IPV6_GROUPS;
  const groups = new Array(count);
  let gap = -1;
  let gapSize = 1;
  let run = 0;
  for (let i = 0; i < count; i++) {
    const group = (bytes[i * 2] << 8) | bytes[i * 2 + 1];
    groups[i] = group.toString(16);
    run = group === 0 ? run + 1 : 0;
    if (run > gapSize) {
      gap = i - run + 1;
      gapSize = run;
    }
  }
  if (count < IPV6_GROUPS) groups.push(writeIpv4(bytes, IPV4_TAIL));
  if (gap === -1) return groups.join(':');
  const head = groups.slice(0, gap).join(':');
  const tail = groups.slice(gap + gapSize).join(':');
  return `${head}::${tail}`;
};

const bytesToIp = (bytes) => {
  const isBytes = bytes !== null && toBytes(bytes) === bytes;
  const size = isBytes ? bytes.length : -1;
  if (size === IPV4_BYTES) return writeIpv4(bytes, 0);
  if (size === IPV6_BYTES) return writeIpv6(bytes);
  throw new TypeError('IP address must be a Uint8Array of 4 or 16 bytes');
};

// An IPv6 address can have a zone id. Node.js reports interface names that
// net.isIPv6 refuses, such as docker_gwbridge, so more than it accepts is read
const readScoped = (text) => {
  const at = text.indexOf('%');
  if (at === -1) return ipToBytes(text);
  if (!ZONE_ID.test(text.slice(at + 1))) return null;
  const address = text.slice(0, at);
  return address.includes(':') ? readIpv6(address) : null;
};

const isLoopbackIpv6 = (bytes) => {
  if (isMapped(bytes)) return bytes[IPV4_TAIL] === LOOPBACK_NET;
  const last = IPV6_BYTES - 1;
  for (let i = 0; i < last; i++) {
    if (bytes[i] !== 0) return false;
  }
  return bytes[last] === 1;
};

// Only the given text is looked at, a name is not resolved
const isLoopback = (host) => {
  if (typeof host !== 'string') return false;
  const isBracketed = host.startsWith('[') && host.endsWith(']');
  const bytes = readScoped(isBracketed ? host.slice(1, -1) : host);
  // Brackets are for IPv6 only: no name with them matches the pattern
  if (bytes === null) return LOCAL_NAME.test(host);
  if (bytes.length === IPV6_BYTES) return isLoopbackIpv6(bytes);
  return !isBracketed && bytes[0] === LOOPBACK_NET;
};

// One IPv6 host usually owns a whole /64, so it counts as one client
const ipNetwork = (ip) => {
  if (typeof ip !== 'string' || !ip.includes(':')) return ip;
  const bytes = readScoped(ip);
  if (bytes === null) return ip;
  if (isMapped(bytes)) return writeIpv4(bytes, IPV4_TAIL);
  bytes.fill(0, NETWORK_BYTES);
  return `${writeIpv6(bytes)}/${NETWORK_BITS}`;
};

module.exports = { ipToBytes, bytesToIp, isLoopback, ipNetwork };
