'use strict';

// Name of a typed array from its internal slot, undefined for anything
// else: true for a Uint8Array or Buffer of any realm, a vm context
// included, and false for an object that only borrows the prototype
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag,
).get;

const isUint8Array = (value) => TYPED_ARRAY_TAG.call(value) === 'Uint8Array';

// The decoder has a high fixed cost, and most encoded values are short
const SHORT_TEXT = 64;
const ASCII_DECODER = new TextDecoder();

const decodeAscii = (codes) =>
  codes.length > SHORT_TEXT
    ? ASCII_DECODER.decode(codes)
    : String.fromCharCode.apply(null, codes);

// Character codes by digit
const HEX_CODES = Uint8Array.from('0123456789abcdef', (digit) =>
  digit.charCodeAt(0),
);

// Value of a lowercase hex digit by character code, -1 for anything else
const hexDigit = (code) => {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
};

const bytesToHex = (bytes) => {
  if (!isUint8Array(bytes)) {
    throw new TypeError('bytesToHex expects a Uint8Array');
  }
  const codes = new Uint8Array(bytes.length * 2);
  for (let i = 0; i < bytes.length; i++) {
    codes[i * 2] = HEX_CODES[bytes[i] >> 4];
    codes[i * 2 + 1] = HEX_CODES[bytes[i] & 15];
  }
  return decodeAscii(codes);
};

// Only the canonical form is accepted, else null: lowercase, even length
const hexToBytes = (hex) => {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    const high = hexDigit(hex.charCodeAt(i * 2));
    const low = hexDigit(hex.charCodeAt(i * 2 + 1));
    if (high < 0 || low < 0) return null;
    bytes[i] = (high << 4) | low;
  }
  return bytes;
};

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_TEXT = /^[A-Za-z0-9_-]*$/;
// Character codes by digit and digits by character code
const BASE64URL_CODES = new Uint8Array(64);
const BASE64URL_DIGITS = new Uint8Array(128);
for (let i = 0; i < BASE64URL.length; i++) {
  const code = BASE64URL.charCodeAt(i);
  BASE64URL_CODES[i] = code;
  BASE64URL_DIGITS[code] = i;
}

const bytesToBase64url = (bytes) => {
  if (!isUint8Array(bytes)) {
    throw new TypeError('bytesToBase64url expects a Uint8Array');
  }
  const codes = new Uint8Array(Math.ceil((bytes.length * 4) / 3));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      codes[index++] = BASE64URL_CODES[(value >> bits) & 63];
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) codes[index] = BASE64URL_CODES[value << (6 - bits)];
  return decodeAscii(codes);
};

// Only the canonical unpadded form is accepted, else null: bits left over
// after the last whole byte must be zero, so no two texts decode alike
const base64urlToBytes = (text) => {
  const isText = typeof text === 'string' && BASE64URL_TEXT.test(text);
  if (!isText || text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (let i = 0; i < text.length; i++) {
    value = (value << 6) | BASE64URL_DIGITS[text.charCodeAt(i)];
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    bytes[index++] = (value >> bits) & 255;
    value &= (1 << bits) - 1;
  }
  return value === 0 ? bytes : null;
};

// Parts are checked first: set() would truncate wider elements silently
const concatBytes = (...parts) => {
  let length = 0;
  for (let i = 0; i < parts.length; i++) {
    if (!isUint8Array(parts[i])) {
      throw new TypeError('concatBytes expects Uint8Array parts');
    }
    length += parts[i].length;
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (let i = 0; i < parts.length; i++) {
    bytes.set(parts[i], offset);
    offset += parts[i].length;
  }
  return bytes;
};

const byteLengthGetter = (type) =>
  Object.getOwnPropertyDescriptor(type.prototype, 'byteLength').get;

// Getter of the internal byte length by the tag of a buffer: it throws for
// anything but a buffer of that type, of any realm, so a tag is not trusted
const BUFFER_LENGTH = new Map();
BUFFER_LENGTH.set('[object ArrayBuffer]', byteLengthGetter(ArrayBuffer));
if (typeof SharedArrayBuffer === 'function') {
  const getLength = byteLengthGetter(SharedArrayBuffer);
  BUFFER_LENGTH.set('[object SharedArrayBuffer]', getLength);
}

// Zero-copy bytes of any binary data, null for anything else
const toBytes = (data) => {
  if (typeof data !== 'object' || data === null) return null;
  if (isUint8Array(data)) return data;
  try {
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    const tag = Object.prototype.toString.call(data);
    const getLength = BUFFER_LENGTH.get(tag);
    if (getLength === undefined) return null;
    getLength.call(data);
    return new Uint8Array(data);
  } catch {
    return null;
  }
};

module.exports = {
  bytesToHex,
  hexToBytes,
  bytesToBase64url,
  base64urlToBytes,
  concatBytes,
  toBytes,
};
