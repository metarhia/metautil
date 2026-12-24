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

module.exports = { bytesToHex, hexToBytes };
