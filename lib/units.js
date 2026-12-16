'use strict';

const SIZE_UNITS = ['KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

const bytesToSize = (bytes) => {
  if (bytes === 0) return '0';
  const order = Math.floor(Math.log(Math.abs(bytes)) / Math.log(1000));
  const exp = Math.min(Math.max(order, 0), SIZE_UNITS.length);
  const size = bytes / 1000 ** exp;
  const short = Math.round(size);
  const unit = exp === 0 ? '' : ` ${SIZE_UNITS[exp - 1]}`;
  return `${String(short)}${unit}`;
};

// Decimal exponent per unit: kb → 3, mb → 6, ... yb → 24
const UNIT_SIZES = Object.fromEntries(
  SIZE_UNITS.map((unit, i) => [unit.toLowerCase(), 3 * (i + 1)]),
);

const sizeToBytes = (size) => {
  const unit = size.slice(-2).toLowerCase();
  const value = parseInt(size, 10);
  const exp = UNIT_SIZES[unit];
  if (exp === undefined) return value;
  return value * 10 ** exp;
};

module.exports = { bytesToSize, sizeToBytes };
