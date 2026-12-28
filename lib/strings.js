'use strict';

const replace = (str, substr, newstr) => {
  if (substr === '') return str;
  // Function form inserts newstr literally, without `$&`/`$1` expansion
  return str.replaceAll(substr, () => newstr);
};

const between = (s, prefix, suffix) => {
  let i = s.indexOf(prefix);
  if (i === -1) return '';
  s = s.substring(i + prefix.length);
  if (suffix !== undefined && suffix !== '') {
    i = s.indexOf(suffix);
    if (i === -1) return '';
    s = s.substring(0, i);
  }
  return s;
};

const split = (s, separator) => {
  const i = s.indexOf(separator);
  if (i < 0) return [s, ''];
  return [s.slice(0, i), s.slice(i + separator.length)];
};

const inRange = (x, min, max) => x >= min && x <= max;

const isFirstUpper = (s) => s.length > 0 && inRange(s[0], 'A', 'Z');

const isFirstLower = (s) => s.length > 0 && inRange(s[0], 'a', 'z');

const isFirstLetter = (s) => isFirstUpper(s) || isFirstLower(s);

const toLowerCamel = (s) => s.charAt(0).toLowerCase() + s.slice(1);

const toUpperCamel = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const toLower = (s) => s.toLowerCase();

const toCamel = (separator) => (s) => {
  const words = s.split(separator);
  const first = words.length > 0 ? words.shift().toLowerCase() : '';
  return first + words.map(toLower).map(toUpperCamel).join('');
};

const spinalToCamel = toCamel('-');

const snakeToCamel = toCamel('_');

const isConstant = (s) => s === s.toUpperCase();

const fileExt = (fileName) => {
  const dot = fileName.lastIndexOf('.');
  const slash = fileName.lastIndexOf('/');
  if (slash > dot) return '';
  return fileName.substring(dot + 1).toLowerCase();
};

const trimLines = (s) => {
  const chunks = s.split('\n').map((d) => d.trim());
  return chunks.filter((d) => d !== '').join('\n');
};

const MAX_LOG_LINE = 200;
// Control and format characters, line and paragraph separators
const LOG_UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

const escapeChar = (char) => `\\u{${char.codePointAt(0).toString(16)}}`;

// The limit counts the characters of the text, before they are escaped
const toLogLine = (text, limit = MAX_LOG_LINE) => {
  const isLong = text.length > limit;
  const shown = isLong ? `${text.slice(0, limit)}...` : text;
  return shown.replace(LOG_UNSAFE, escapeChar);
};

module.exports = {
  replace,
  between,
  split,
  isFirstUpper,
  isFirstLower,
  isFirstLetter,
  toLowerCamel,
  toUpperCamel,
  toLower,
  toCamel,
  spinalToCamel,
  snakeToCamel,
  isConstant,
  fileExt,
  trimLines,
  toLogLine,
};
