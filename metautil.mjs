// error.js

class Error extends globalThis.Error {
  constructor(message, options = {}) {
    super(message);
    const hasOptions = options !== null && typeof options === 'object';
    const opts = hasOptions ? options : { code: options };
    const { code, cause, name = new.target.name } = opts;
    this.code = code;
    this.cause = cause;
    this.name = name;
  }
}

class DomainError extends Error {
  constructor(code, options = {}) {
    const hasCode = typeof code !== 'object';
    const opt = hasCode ? { ...options, code } : code;
    super('Domain error', opt);
  }

  toError(errors) {
    const { code, cause } = this;
    const message = errors[this.code] ?? this.message;
    return new Error(message, { code, cause });
  }
}

const isError = (err) => err?.constructor?.name?.includes('Error') === true;

// strings.js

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

// keys.js

const isSpecialKey = (key) =>
  key === '__proto__' || key === 'constructor' || key === 'prototype';

const writeObjectKey = (target, key, value) => {
  if (!isSpecialKey(key)) {
    target[key] = value;
    return;
  }
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
};

const readOwn = (target, key) => {
  if (isSpecialKey(key)) {
    return Object.getOwnPropertyDescriptor(target, key)?.value;
  }
  return Object.hasOwn(target, key) ? target[key] : undefined;
};

// bytes.js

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

// Codecs of the platform, null without one. Their decoders accept more than
// the canonical text, so each `decode` below checks it and gives null for the
// rest. `Buffer` is read from the global object, or a bundler would add its
// own copy, and an old polyfill lacks base64url
const NodeBuffer = globalThis.Buffer;
const hasBuffer = NodeBuffer?.isEncoding?.('base64url') === true;
const isCodec = (encode, decode) =>
  typeof encode === 'function' && typeof decode === 'function';

// Buffer skips what it does not know: only encoding again tells
const bufferCodec = (encoding) => ({
  encode: ({ buffer, byteOffset, length }) =>
    NodeBuffer.from(buffer, byteOffset, length).toString(encoding),
  decode: (text) => {
    const bytes = NodeBuffer.from(text, encoding);
    if (bytes.toString(encoding) !== text) return null;
    // A small Buffer is a part of a shared pool, so it is copied
    const isWhole = bytes.buffer.byteLength === bytes.length;
    return new Uint8Array(isWhole ? bytes.buffer : bytes);
  },
});

const decodeOrNull = (decode, text, options) => {
  try {
    return decode.call(Uint8Array, text, options);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
};

// fromHex accepts upper case too
const hexMethods = ({ toHex }, { fromHex }) => ({
  encode: (bytes) => toHex.call(bytes),
  decode: (text) => {
    const bytes = decodeOrNull(fromHex, text);
    return bytes !== null && toHex.call(bytes) === text ? bytes : null;
  },
});

const TEXT_OPTIONS = { alphabet: 'base64url', omitPadding: true };
// Bits of the last digit after the last whole byte, by text length modulo 4
const SPARE_BITS = [0, 0, 0b1111, 0b11];

// fromBase64 skips whitespace and padding, which leaves fewer bytes than the
// length of the text means, and ignores the spare bits
const base64urlMethods = ({ toBase64 }, { fromBase64 }) => ({
  encode: (bytes) => toBase64.call(bytes, TEXT_OPTIONS),
  decode: (text) => {
    const bytes = decodeOrNull(fromBase64, text, TEXT_OPTIONS);
    const { length } = text;
    if (bytes?.length !== Math.floor((length * 3) / 4)) return null;
    const last = BASE64URL_DIGITS[text.charCodeAt(length - 1)];
    return (last & SPARE_BITS[length % 4]) === 0 ? bytes : null;
  },
});

// Buffer is faster than fromHex, and the base64 methods than Buffer
const selectHexCodec = () => {
  if (hasBuffer) return bufferCodec('hex');
  const { prototype, fromHex } = Uint8Array;
  if (!isCodec(prototype.toHex, fromHex)) return null;
  return hexMethods(prototype, Uint8Array);
};

const selectBase64urlCodec = () => {
  const { prototype, fromBase64 } = Uint8Array;
  const hasMethods = isCodec(prototype.toBase64, fromBase64);
  if (hasMethods) return base64urlMethods(prototype, Uint8Array);
  return hasBuffer ? bufferCodec('base64url') : null;
};

const HEX_CODEC = selectHexCodec();
const BASE64URL_CODEC = selectBase64urlCodec();

// A native decoder has a high fixed cost too
const SHORT_CODE = 256;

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
  // A native encoder may refuse the empty array of a detached buffer
  if (bytes.length === 0) return '';
  if (HEX_CODEC !== null) return HEX_CODEC.encode(bytes);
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
  if (HEX_CODEC !== null && hex.length > SHORT_CODE) {
    return HEX_CODEC.decode(hex);
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    const high = hexDigit(hex.charCodeAt(i * 2));
    const low = hexDigit(hex.charCodeAt(i * 2 + 1));
    if (high < 0 || low < 0) return null;
    bytes[i] = (high << 4) | low;
  }
  return bytes;
};

const bytesToBase64url = (bytes) => {
  if (!isUint8Array(bytes)) {
    throw new TypeError('bytesToBase64url expects a Uint8Array');
  }
  if (bytes.length === 0) return '';
  if (BASE64URL_CODEC !== null) return BASE64URL_CODEC.encode(bytes);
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
  if (typeof text !== 'string' || text.length % 4 === 1) return null;
  if (BASE64URL_CODEC !== null && text.length > SHORT_CODE) {
    return BASE64URL_CODEC.decode(text);
  }
  if (!BASE64URL_TEXT.test(text)) return null;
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
BUFFER_LENGTH.set('ArrayBuffer', byteLengthGetter(ArrayBuffer));
if (typeof SharedArrayBuffer === 'function') {
  const getLength = byteLengthGetter(SharedArrayBuffer);
  BUFFER_LENGTH.set('SharedArrayBuffer', getLength);
}

// Zero-copy bytes of any binary data, null for anything else
const toBytes = (data) => {
  if (typeof data !== 'object' || data === null) return null;
  if (isUint8Array(data)) return data;
  try {
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    const getLength = BUFFER_LENGTH.get(data[Symbol.toStringTag]);
    if (getLength === undefined) return null;
    getLength.call(data);
    return new Uint8Array(data);
  } catch {
    return null;
  }
};

// array.js

const sample = (array, random = Math.random) => {
  const index = Math.floor(random() * array.length);
  return array[index];
};

const shuffle = (array, random = Math.random) => {
  // Based on Fisher-Yates shuffle algorithm
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
  return array;
};

const projection = (source, fields) => {
  const result = {};
  for (const key of fields) {
    if (Object.hasOwn(source, key)) {
      writeObjectKey(result, key, source[key]);
    }
  }
  return result;
};

// The list must be partitioned: every item that is before comes first
const partitionPoint = (list, isBefore) => {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = low + ((high - low) >>> 1);
    if (isBefore(list[middle])) low = middle + 1;
    else high = middle;
  }
  return low;
};

const chunksOf = (list, size) => {
  if (!Array.isArray(list)) throw new TypeError('List must be an array');
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new TypeError('Chunk size must be a positive safe integer');
  }
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  return chunks;
};

// bounded.js

const BOUNDED_CAPACITY_ERROR =
  'Capacity must be a non-negative safe integer or Infinity';

// `size > NaN` is always false: an invalid capacity would evict nothing
const checkBounded = (collection, capacity, onEvict) => {
  if (typeof collection?.size !== 'number') {
    throw new TypeError('Collection must be a Map or a Set');
  }
  if (onEvict !== undefined && typeof onEvict !== 'function') {
    throw new TypeError('Eviction callback must be a function');
  }
  if (capacity === Infinity) return;
  if (!Number.isSafeInteger(capacity) || capacity < 0) {
    throw new TypeError(BOUNDED_CAPACITY_ERROR);
  }
};

// Map and Set iterate in insertion order and their iterators stay valid
// while entries are deleted, also by the callback. It gets an entry that
// is already removed, so it can delete it again or release what it held.
// One pass over the initial number of entries: a callback that puts entries
// back leaves the collection above capacity instead of looping forever
const evictOldest = (collection, capacity, onEvict) => {
  if (collection.size <= capacity) return;
  let left = collection.size;
  for (const entry of collection.entries()) {
    if (collection.size <= capacity || left-- === 0) return;
    const isEvicted = collection.delete(entry[0]);
    if (isEvicted && onEvict) onEvict(entry[0], entry[1]);
  }
};

const trimOldest = (collection, capacity, onEvict) => {
  checkBounded(collection, capacity, onEvict);
  evictOldest(collection, capacity, onEvict);
};

// A value replaced under its own key is not evicted
const remember = (map, key, value, capacity, onEvict) => {
  checkBounded(map, capacity, onEvict);
  map.delete(key);
  map.set(key, value);
  evictOldest(map, capacity, onEvict);
  return value;
};

// numbers.js

const isIntegerInRange = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) &&
  typeof min === 'number' &&
  typeof max === 'number' &&
  value >= min &&
  value <= max;

// timers.js

// Larger delays overflow the signed 32-bit timer range in Node and browsers.
const validateDuration = (msec, name = 'msec') => {
  if (!Number.isInteger(msec) || msec < 0 || msec > 2147483647) {
    throw new TypeError(`${name} must be an integer from 0 to 2147483647 ms`);
  }
};

// async.js

const POLL_INTERVAL = 10;

const toBool = [() => true, () => false];

const timeoutError = (msec) =>
  new Error(`Timeout of ${String(msec)}ms reached`, 'ETIMEOUT');

const abortable = (msec, signal, onElapsed) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return void reject(signal.reason);
    validateDuration(msec);
    if (signal === null) {
      setTimeout(() => {
        onElapsed(resolve, reject);
      }, msec);
      return;
    }
    let timer = null;
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason);
    };
    // Goes first: an invalid signal throws here and must not leave a timer.
    signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      onElapsed(resolve, reject);
    }, msec);
  });

const timeout = (msec, signal = null) =>
  abortable(msec, signal, (resolve, reject) => {
    reject(timeoutError(msec));
  });

const delay = (msec, signal = null) =>
  abortable(msec, signal, (resolve) => {
    resolve();
  });

const timeoutify = (promise, msec) =>
  new Promise((resolve, reject) => {
    let timer = null;
    const settleWith = (settle) => (value) => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      settle(value);
    };
    // Observe late rejections even when the requested duration is invalid.
    Promise.resolve(promise).then(settleWith(resolve), settleWith(reject));
    validateDuration(msec);
    timer = setTimeout(() => {
      timer = null;
      reject(timeoutError(msec));
    }, msec);
  });

// The deadline and the signal are checked between probes, never during one.
const until = async (probe, msec, options = {}) => {
  const { interval = POLL_INTERVAL, signal = null } = options;
  if (signal?.aborted) throw signal.reason;
  validateDuration(msec);
  validateDuration(interval, 'interval');
  const deadline = performance.now() + msec;
  for (;;) {
    let value;
    try {
      value = await probe();
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw error;
    }
    if (signal?.aborted) throw signal.reason;
    if (value) return value;
    const left = deadline - performance.now();
    if (left <= 0) throw timeoutError(msec);
    await delay(Math.min(interval, Math.ceil(left)), signal);
  }
};

const untilAborted = (task, signal = null) => {
  if (!signal) return Promise.resolve(task);
  return new Promise((resolve, reject) => {
    let listening = false;
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason);
    };
    const settleWith = (settle) => (value) => {
      // An invalid signal has already rejected and may lack this method.
      if (listening) signal.removeEventListener('abort', onAbort);
      settle(value);
    };
    // Observe late rejections even when the signal wins.
    Promise.resolve(task).then(settleWith(resolve), settleWith(reject));
    if (signal.aborted) return void reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    listening = true;
  });
};

// Without AbortSignal.any the listeners stay until one of the signals aborts.
const linkSignals = (signals) => {
  const controller = new AbortController();
  for (let i = 0; i < signals.length; i++) {
    const signal = signals[i];
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
  }
  const onAbort = (event) => {
    for (let i = 0; i < signals.length; i++) {
      signals[i].removeEventListener('abort', onAbort);
    }
    controller.abort(event.target.reason);
  };
  for (let i = 0; i < signals.length; i++) {
    signals[i].addEventListener('abort', onAbort, { once: true });
  }
  return controller.signal;
};

// Runtimes may hold the sources of AbortSignal.any weakly, so a source nobody
// else refers to, like an inline AbortSignal.timeout, would be collected.
const signalSources = new WeakMap();

const anySignal = (...signals) => {
  const sources = [];
  for (let i = 0; i < signals.length; i++) {
    const signal = signals[i];
    if (signal === null || signal === undefined) continue;
    if (!(signal instanceof AbortSignal)) {
      throw new TypeError('Signal must be an AbortSignal');
    }
    if (!sources.includes(signal)) sources.push(signal);
  }
  // A single signal is returned as is; no signal at all gives undefined.
  if (sources.length < 2) return sources[0];
  if (typeof AbortSignal.any !== 'function') return linkSignals(sources);
  const combined = AbortSignal.any(sources);
  signalSources.set(combined, sources);
  return combined;
};

const createDeferred = (fn) => ({ fn, timer: null, args: null });

const invokeDeferred = (deferred) => {
  const { fn, args } = deferred;
  deferred.args = null;
  fn(...args);
};

const deferredControls = (deferred, wrapped) => ({
  fn: wrapped,
  cancel: () => {
    if (deferred.timer === null) return;
    clearTimeout(deferred.timer);
    deferred.timer = null;
    deferred.args = null;
  },
  flush: () => {
    if (deferred.timer === null) return;
    clearTimeout(deferred.timer);
    deferred.timer = null;
    if (deferred.args !== null) invokeDeferred(deferred);
  },
});

const throttle = (fn, msec) => {
  const deferred = createDeferred(fn);

  const tick = () => {
    deferred.timer = null;
    if (deferred.args === null) return;
    deferred.timer = setTimeout(tick, msec);
    invokeDeferred(deferred);
  };

  const wrapped = (...args) => {
    deferred.args = args;
    if (deferred.timer === null) tick();
  };

  return deferredControls(deferred, wrapped);
};

const debounce = (fn, msec) => {
  const deferred = createDeferred(fn);

  const elapsed = () => {
    deferred.timer = null;
    invokeDeferred(deferred);
  };

  const wrapped = (...args) => {
    deferred.args = args;
    if (deferred.timer !== null) clearTimeout(deferred.timer);
    deferred.timer = setTimeout(elapsed, msec);
  };

  return deferredControls(deferred, wrapped);
};

// datetime.js

const DURATION_UNITS = {
  d: 86400,
  h: 3600,
  m: 60,
  s: 1,
};

const duration = (s) => {
  if (typeof s === 'number') return s;
  if (typeof s !== 'string') return 0;
  let result = 0;
  const parts = s.split(' ');
  for (const part of parts) {
    const unit = part.slice(-1);
    const digits = part.slice(0, -1);
    const value = parseInt(digits, 10);
    const mult = DURATION_UNITS[unit];
    if (!Number.isNaN(value) && mult !== undefined) result += value * mult;
  }
  return result * 1000;
};

const twoDigit = (n) => n.toString().padStart(2, '0');

const utcDate = (date) => {
  const yyyy = date.getUTCFullYear().toString();
  const mm = twoDigit(date.getUTCMonth() + 1);
  const dd = twoDigit(date.getUTCDate());
  return `${yyyy}-${mm}-${dd}`;
};

const nowDate = (date = new Date()) => utcDate(date);

const nowDateTimeUTC = (date = new Date(), timeSep = ':') => {
  const hh = twoDigit(date.getUTCHours());
  const min = twoDigit(date.getUTCMinutes());
  const ss = twoDigit(date.getUTCSeconds());
  return `${utcDate(date)}T${hh}${timeSep}${min}${timeSep}${ss}`;
};

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const NAME_LEN = 3;

const parseName = (names) => (s) => {
  const name = s.substring(0, NAME_LEN);
  const i = names.indexOf(name);
  return i >= 0 ? i + 1 : -1;
};

const parseMonth = parseName(MONTHS);

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parseDay = parseName(DAYS);

const ORDINAL = ['st', 'nd', 'rd', 'th'];

const isOrdinal = (s) => ORDINAL.some((d) => s.endsWith(d));

const YEAR_LEN = 4;

const parseEvery = (s = '') => {
  let YY = -1;
  let MM = -1;
  let DD = -1;
  let wd = -1;
  let hh = -1;
  let mm = -1;
  let ms = 0;
  const parts = s.split(' ');
  for (const part of parts) {
    if (part.includes(':')) {
      const hm = split(part, ':');
      const h = hm[0];
      const m = hm[1];
      if (h !== '') hh = parseInt(h, 10);
      mm = m === '' ? 0 : parseInt(m, 10);
      continue;
    }
    if (isOrdinal(part)) {
      DD = parseInt(part, 10);
      continue;
    }
    if (part.length === YEAR_LEN) {
      YY = parseInt(part, 10);
      continue;
    }
    if (MM === -1) {
      MM = parseMonth(part);
      if (MM > -1) continue;
    }
    if (wd === -1) {
      wd = parseDay(part);
      if (wd > -1) continue;
    }
    const unit = part.slice(-1);
    const mult = DURATION_UNITS[unit];
    if (typeof mult === 'number') {
      const value = parseInt(part, 10);
      if (!Number.isNaN(value)) ms += value * mult;
    }
  }
  return { YY, MM, DD, wd, hh, mm, ms: ms > 0 ? ms * 1000 : -1 };
};

const nextEvent = (ev, d = new Date()) => {
  let ms = 0;
  const Y = d.getUTCFullYear();
  const M = d.getUTCMonth() + 1;
  const D = d.getUTCDate();
  const w = d.getUTCDay() + 1;
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();

  const iY = ev.YY > -1;
  const iM = ev.MM > -1;
  const iD = ev.DD > -1;
  const iw = ev.wd > -1;
  const ih = ev.hh > -1;
  const im = ev.mm > -1;
  const ims = ev.ms > -1;

  if (iY && ev.YY !== Y) return ev.YY < Y ? -1 : 0;
  if (iM && ev.MM !== M) return ev.MM < M ? -1 : 0;
  if (iD && ev.DD !== D) return ev.DD < D ? -1 : 0;
  if (iw && ev.wd !== w) return 0;
  const hourPassed = ev.hh < h;
  const minutePassed = ev.hh === h && im && ev.mm < m;
  if (ih && (hourPassed || minutePassed)) return -1;

  if (ih) ms += (ev.hh - h) * DURATION_UNITS.h;
  if (im) ms += (ev.mm - m) * DURATION_UNITS.m;

  ms *= 1000;
  if (ims) ms += ev.ms;
  return ms;
};

// objects.js

const makePrivate = (instance) => {
  const iface = {};
  const fields = Object.keys(instance);
  for (const fieldName of fields) {
    const field = instance[fieldName];
    if (isConstant(fieldName)) {
      iface[fieldName] = field;
    } else if (typeof field === 'function') {
      const boundMethod = field.bind(instance);
      iface[fieldName] = boundMethod;
      instance[fieldName] = boundMethod;
    }
  }
  return iface;
};

const protect = (allowMixins, ...namespaces) => {
  for (const namespace of namespaces) {
    const names = Object.keys(namespace);
    for (const name of names) {
      const target = namespace[name];
      if (!allowMixins.includes(name)) Object.freeze(target);
    }
  }
};

const jsonParse = (data = null) => {
  if (data === null) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
};

const isHashObject = (o) =>
  typeof o === 'object' && o !== null && !Array.isArray(o);

const NATIVE_OBJECT_SOURCE = Function.prototype.toString.call(Object);

// The `Object.prototype` of another realm: it ends the chain and its own
// constructor is a native `Object` function whose `prototype` it is
const isForeignObjectPrototype = (prototype) => {
  if (Object.getPrototypeOf(prototype) !== null) return false;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'constructor');
  if (descriptor === undefined) return false;
  const constructor = descriptor.value;
  if (typeof constructor !== 'function') return false;
  const source = Function.prototype.toString.call(constructor);
  return source === NATIVE_OBJECT_SOURCE && constructor.prototype === prototype;
};

const isPlainObject = (value) => {
  if (!isHashObject(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype === null || prototype === Object.prototype) return true;
  return isForeignObjectPrototype(prototype);
};

const isEnumerable = Object.prototype.propertyIsEnumerable;

// The count check is exact only for distinct names
const hasExactKeys = (value, names) => {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== names.length) return false;
  for (let i = 0; i < names.length; i++) {
    // Usually the order is the same, and comparing is faster than a lookup
    if (keys[i] === names[i]) continue;
    if (!isEnumerable.call(value, names[i])) return false;
  }
  return true;
};

// `isPlainObject` accepts a module namespace: its prototype is null. Exports
// are live bindings that cannot be frozen
const isModuleNamespace = (value) => {
  if (Object.getPrototypeOf(value) !== null) return false;
  const tag = Object.getOwnPropertyDescriptor(value, Symbol.toStringTag);
  return tag !== undefined && tag.value === 'Module' && !tag.configurable;
};

const isFreezable = (value) => {
  if (Array.isArray(value)) return true;
  return isPlainObject(value) && !isModuleNamespace(value);
};

// Looking at a small object again is cheaper than remembering it
const SMALL_OBJECT = 16;

// A whole call has frozen these with everything that it follows below them.
// Frozen data can not change, so walking them again would freeze nothing more
const deeplyFrozen = new WeakSet();

// Only arrays and plain objects are frozen and walked: other objects may be
// live, a frozen timer breaks the timers of the whole process. The value is
// data: only enumerable properties with string keys are read and followed
const deepFreeze = (value) => {
  const seen = new Set();
  const pending = [value];
  let isComplete = true;
  while (pending.length > 0) {
    const target = pending.pop();
    if (seen.has(target) || deeplyFrozen.has(target)) continue;
    if (!isFreezable(target)) {
      isComplete = false;
      continue;
    }
    Object.freeze(target);
    const count = pending.length;
    const keys = Object.keys(target);
    for (let i = 0; i < keys.length; i++) {
      const child = target[keys[i]];
      if (typeof child === 'object' && child !== null) pending.push(child);
    }
    const isParent = pending.length > count;
    if (isParent || keys.length > SMALL_OBJECT) seen.add(target);
  }
  // An object left as is may become plain, so the next call looks again
  if (isComplete) for (const target of seen) deeplyFrozen.add(target);
  return value;
};

const flatObject = (source, fields = []) => {
  const target = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = readOwn(source, key);
    if (!isHashObject(value)) {
      writeObjectKey(target, key, value);
      continue;
    }
    if (fields.length > 0 && !fields.includes(key)) {
      writeObjectKey(target, key, { ...value });
      continue;
    }
    const childKeys = Object.keys(value);
    for (let j = 0; j < childKeys.length; j++) {
      const childKey = childKeys[j];
      const childValue = readOwn(value, childKey);
      const combined = `${key}${toUpperCamel(childKey)}`;
      if (Object.hasOwn(source, combined)) {
        const error = `Can not combine keys: key "${combined}" already exists`;
        throw new Error(error);
      }
      writeObjectKey(target, combined, childValue);
    }
  }
  return target;
};

const unflatObject = (source, fields) => {
  const result = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = readOwn(source, key);
    const prefix = fields.find((name) => key.startsWith(name));
    if (prefix !== undefined) {
      if (Object.hasOwn(source, prefix)) {
        throw new Error(`Can not combine keys: key "${prefix}" already exists`);
      }
      const newKey = key.substring(prefix.length).toLowerCase();
      let section = readOwn(result, prefix);
      if (section === undefined) {
        section = {};
        writeObjectKey(result, prefix, section);
      }
      writeObjectKey(section, newKey, value);
      continue;
    }
    writeObjectKey(result, key, value);
  }
  return result;
};

// Match the opening of the first parameter only. Sticky matches below
// stop at unsupported syntax instead of searching further into the body.
const PARAMS_START = /^(?:async\s+)?(?:function\b\s*)?(?:[\w$]+\s*)?\(\s*\{\s*/;
const PARAM_FIELD = /([a-z_$][\w$]*)(?:\s*:\s*[\w$]+)?\s*([,}=])\s*/iy;
const PARAM_DEFAULT =
  /(?:'[^'\\]*'|"[^"\\]*"|[-\w$.]+|\{\s*\}|\[\s*\])\s*([,}])\s*/y;

const getSignature = (method) => {
  const src = Function.prototype.toString.call(method);
  const start = PARAMS_START.exec(src);
  if (!start) return [];
  const keys = [];
  PARAM_FIELD.lastIndex = start[0].length;
  while (src[PARAM_FIELD.lastIndex] !== '}') {
    const field = PARAM_FIELD.exec(src);
    if (!field) return [];
    keys.push(field[1]);
    if (field[2] === '}') break;
    if (field[2] === '=') {
      PARAM_DEFAULT.lastIndex = PARAM_FIELD.lastIndex;
      const value = PARAM_DEFAULT.exec(src);
      if (!value) return [];
      if (value[1] === '}') break;
      PARAM_FIELD.lastIndex = PARAM_DEFAULT.lastIndex;
    }
  }
  return keys;
};

const namespaceByPath = (namespace, path) => {
  const parts = split(path, '.');
  const key = parts[0];
  const rest = parts[1];
  const step = namespace[key];
  if (step === undefined || step === null) return null;
  if (rest === '') return step;
  return namespaceByPath(step, rest);
};

const serializeArguments = (fields, args) => {
  if (fields === undefined || fields === null) return '';
  const data = {};
  for (const par of fields) {
    writeObjectKey(data, par, args[par]);
  }
  return JSON.stringify(data);
};

const firstKey = (obj) => Object.keys(obj).find(isFirstLetter);

const isInstanceOf = (obj, constrName) => obj?.constructor?.name === constrName;

// collector.js

class Collector {
  #expected;
  #count = 0;
  #state = 'pending';
  #cause;
  #promise = null;
  #resolve = null;
  #reject = null;
  #controller = null;
  #timer = null;

  #data = {};
  #timeout;

  exact;
  reassign;
  defaults;
  validate;

  constructor(keys, options = {}) {
    const { exact = true, reassign = false, timeout = 0 } = options;
    const { defaults = {}, validate = null } = options;
    validateDuration(timeout, 'Collector timeout');
    const expected = new Set();
    for (const key of keys) {
      if (typeof key !== 'string') throw new TypeError('Expected string key');
      if (expected.has(key)) {
        throw new TypeError(`Duplicate collector key: ${key}`);
      }
      expected.add(key);
    }
    this.#expected = expected;
    this.exact = Boolean(exact);
    this.reassign = Boolean(reassign);
    this.#timeout = timeout;
    this.defaults = defaults ?? {};
    this.validate = validate;
    if (timeout > 0) this.#timer = setTimeout(() => this.#expire(), timeout);
    if (expected.size === 0) this.#complete();
  }

  get data() {
    return this.#data;
  }

  get timeout() {
    return this.#timeout;
  }

  get keys() {
    return Array.from(this.#expected);
  }

  get count() {
    return this.#count;
  }

  get done() {
    return this.#state === 'fulfilled' || this.#state === 'rejected';
  }

  get signal() {
    this.#controller ??= new AbortController();
    return this.#controller.signal;
  }

  #expire() {
    this.#timer = null;
    try {
      const defaults = this.defaults;
      for (const key of Object.keys(defaults)) {
        if (this.#state !== 'pending') break;
        if (!Object.hasOwn(this.#data, key)) this.set(key, defaults[key]);
      }
    } catch (error) {
      this.fail(error);
      return;
    }
    if (this.done) return;
    this.fail(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError',
      ),
    );
  }

  set(key, value) {
    if (this.#state !== 'pending') return;
    const expected = this.#expected.has(key);
    if (typeof key !== 'string' || (!expected && this.exact)) {
      this.fail(new Error(`Unexpected key: ${String(key)}`));
      return;
    }
    const has = Object.hasOwn(this.#data, key);
    if (has && !this.reassign) {
      this.fail(new Error('Collector reassign mode is off'));
      return;
    }
    if (!has && expected) this.#count++;
    writeObjectKey(this.#data, key, value);
    if (this.#count === this.#expected.size) this.#complete();
  }

  #complete() {
    // A callable "then" would cause Promise resolution to call user data.
    if (typeof this.#data.then === 'function') {
      this.fail(new TypeError('Collector data cannot be a thenable'));
      return;
    }
    if (this.validate !== null) {
      this.#state = 'validating';
      try {
        const result = this.validate(this.#data);
        if (typeof result?.then === 'function') {
          Promise.resolve(result).then(
            () => this.#finish('fulfilled'),
            (error) => this.fail(error),
          );
          return;
        }
      } catch (error) {
        this.fail(error);
        return;
      }
    }
    this.#finish('fulfilled');
  }

  take(key, fn, ...args) {
    try {
      fn(...args, (error, data) => {
        if (error !== null && error !== undefined) this.fail(error);
        else this.set(key, data);
      });
    } catch (error) {
      this.fail(error);
    }
  }

  wait(key, source, ...args) {
    try {
      const value = typeof source === 'function' ? source(...args) : source;
      Promise.resolve(value).then(
        (data) => this.set(key, data),
        (error) => this.fail(error),
      );
    } catch (error) {
      this.fail(error);
    }
  }

  collect(sources) {
    for (const key of Object.keys(sources)) this.wait(key, sources[key]);
  }

  fail(error) {
    this.#finish('rejected', error);
  }

  abort(reason = new DOMException('Collector aborted', 'AbortError')) {
    this.fail(reason);
  }

  #finish(state, cause) {
    if (this.done) return;
    this.#state = state;
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    if (state === 'rejected') {
      this.#cause = cause;
      this.#controller ??= new AbortController();
      this.#controller.abort(this.#cause);
      this.#reject?.(this.#cause);
    } else {
      this.#resolve?.(this.#data);
    }
    this.#resolve = null;
    this.#reject = null;
  }

  then(onFulfilled, onRejected) {
    this.#promise ??= new Promise((resolve, reject) => {
      if (this.#state === 'fulfilled') return void resolve(this.#data);
      if (this.#state === 'rejected') return void reject(this.#cause);
      this.#resolve = resolve;
      this.#reject = reject;
    });
    return this.#promise.then(onFulfilled, onRejected);
  }
}

const collect = (keys, options) => new Collector(keys, options);

// circular.js

const INITIAL_CAPACITY = 16;

class CircularBuffer {
  #buffer = new Array(INITIAL_CAPACITY);
  #head = 0;
  #size = 0;

  get size() {
    return this.#size;
  }

  static fromArray(values) {
    const circular = new CircularBuffer();
    const { length } = values;
    let capacity = INITIAL_CAPACITY;
    while (capacity < length) capacity *= 2;
    const buffer = new Array(capacity);
    for (let i = 0; i < length; i++) buffer[i] = values[i];
    circular.#buffer = buffer;
    circular.#size = length;
    return circular;
  }

  #grow() {
    const buffer = this.#buffer;
    const capacity = buffer.length;
    const mask = capacity - 1;
    const head = this.#head;
    const next = new Array(capacity * 2);
    for (let i = 0; i < this.#size; i++) {
      next[i] = buffer[(head + i) & mask];
    }
    this.#buffer = next;
    this.#head = 0;
  }

  unshift(value = undefined) {
    if (this.#size === this.#buffer.length) this.#grow();
    const head = (this.#head - 1) & (this.#buffer.length - 1);
    this.#buffer[head] = value;
    this.#head = head;
    this.#size++;
  }

  push(value = undefined) {
    if (this.#size === this.#buffer.length) this.#grow();
    const tail = (this.#head + this.#size) & (this.#buffer.length - 1);
    this.#buffer[tail] = value;
    this.#size++;
  }

  shift() {
    let value;
    if (this.#size > 0) {
      const head = this.#head;
      value = this.#buffer[head];
      this.#buffer[head] = undefined;
      this.#head = (head + 1) & (this.#buffer.length - 1);
      this.#size--;
    }
    return value;
  }

  pop() {
    let value;
    if (this.#size > 0) {
      const mask = this.#buffer.length - 1;
      const tail = (this.#head + this.#size - 1) & mask;
      value = this.#buffer[tail];
      this.#buffer[tail] = undefined;
      this.#size--;
    }
    return value;
  }

  at(index) {
    const size = this.#size;
    const i = index < 0 ? size + index : index;
    const inRange = Number.isInteger(index) && i >= 0 && i < size;
    const mask = this.#buffer.length - 1;
    return inRange ? this.#buffer[(this.#head + i) & mask] : undefined;
  }

  isEmpty() {
    return this.#size === 0;
  }

  includes(value) {
    const buffer = this.#buffer;
    const mask = buffer.length - 1;
    const head = this.#head;
    const findNaN = Number.isNaN(value);
    for (let i = 0; i < this.#size; i++) {
      const item = buffer[(head + i) & mask];
      if (item === value || (findNaN && Number.isNaN(item))) return true;
    }
    return false;
  }

  every(fn) {
    const buffer = this.#buffer;
    const mask = buffer.length - 1;
    const head = this.#head;
    for (let i = 0; i < this.#size; i++) {
      const offset = (head + i) & mask;
      const value = buffer[offset];
      if (!fn(value, i)) return false;
    }
    return true;
  }

  reduce(fn, ...rest) {
    const size = this.#size;
    const buffer = this.#buffer;
    const mask = buffer.length - 1;
    const head = this.#head;
    const hasInitial = rest.length > 0;
    let index = 0;
    let result = hasInitial ? rest[0] : undefined;
    if (!hasInitial) {
      if (size === 0) throw new TypeError('CircularBuffer is empty');
      result = buffer[head];
      index = 1;
    }
    for (; index < size; index++) {
      const offset = (head + index) & mask;
      const value = buffer[offset];
      result = fn(result, value, index);
    }
    return result;
  }

  clear() {
    this.#buffer = new Array(INITIAL_CAPACITY);
    this.#head = 0;
    this.#size = 0;
  }

  toArray() {
    const buffer = this.#buffer;
    const mask = buffer.length - 1;
    const head = this.#head;
    const size = this.#size;
    const result = new Array(size);
    for (let i = 0; i < size; i++) {
      result[i] = buffer[(head + i) & mask];
    }
    return result;
  }

  [Symbol.iterator]() {
    let index = 0;
    return {
      next: () => {
        if (index >= this.#size) return { done: true, value: undefined };
        const mask = this.#buffer.length - 1;
        const value = this.#buffer[(this.#head + index) & mask];
        index++;
        return { done: false, value };
      },
      [Symbol.iterator]() {
        return this;
      },
    };
  }
}

// events.js

const DONE = Object.freeze({ done: true, value: undefined });
const DEFAULT_MAX_LISTENERS = 10;

class EventIterator {
  #values = null;
  #readers = null;
  #emitter;
  #eventName;
  #listener;
  #onerror = null;
  #signal = null;
  #onabort = null;
  #failure = null;

  constructor(emitter, eventName, signal) {
    if (signal?.aborted) {
      this.#emitter = null;
      this.#failure = { error: signal.reason };
      return;
    }
    this.#emitter = emitter;
    this.#eventName = eventName;
    this.#listener = (value) => {
      if (this.#emitter === null || this.#signal?.aborted) return;
      const reader = this.#readers?.shift();
      if (reader) {
        reader.resolve({ done: false, value });
        return;
      }
      this.#values ??= new CircularBuffer();
      this.#values.push(value);
    };
    emitter.on(eventName, this.#listener);
    if (eventName !== 'error') {
      this.#onerror = (error) => this.#close({ error });
      try {
        emitter.on('error', this.#onerror);
      } catch (error) {
        emitter.off(eventName, this.#listener);
        throw error;
      }
    }
    if (signal) {
      this.#signal = signal;
      this.#onabort = () => {
        this.#values = null;
        this.#close({ error: signal.reason });
      };
      signal.addEventListener('abort', this.#onabort, { once: true });
    }
  }

  next() {
    if (this.#values?.size) {
      const value = this.#values.shift();
      return Promise.resolve({ done: false, value });
    }
    if (this.#failure !== null) {
      this.#values = null;
      const { error } = this.#failure;
      this.#failure = null;
      return Promise.reject(error);
    }
    if (this.#emitter === null) return Promise.resolve(DONE);
    return new Promise((resolve, reject) => {
      this.#readers ??= new CircularBuffer();
      this.#readers.push({ resolve, reject });
    });
  }

  #close(failure = null) {
    if (this.#emitter === null) return;
    this.#emitter.off(this.#eventName, this.#listener);
    if (this.#onerror !== null) this.#emitter.off('error', this.#onerror);
    this.#emitter = null;
    if (this.#signal !== null) {
      this.#signal.removeEventListener('abort', this.#onabort);
      this.#signal = null;
      this.#onabort = null;
    }
    const readers = this.#readers;
    this.#readers = null;
    if (!readers?.size) {
      // A slow consumer must see the error after the last buffered event.
      this.#failure = failure;
      return;
    }
    while (readers.size > 0) {
      const reader = readers.shift();
      if (failure === null) reader.resolve(DONE);
      else reader.reject(failure.error);
    }
  }

  async return() {
    this.#close();
    this.#values = null;
    this.#failure = null;
    return DONE;
  }

  async throw(error) {
    this.#close({ error });
    this.#values = null;
    this.#failure = null;
    throw error;
  }

  [Symbol.asyncIterator]() {
    return this;
  }
}

class EventIterable {
  #emitter = null;
  #eventName = '';
  #signal;

  constructor(emitter, eventName, signal) {
    this.#emitter = emitter;
    this.#eventName = eventName;
    this.#signal = signal;
  }

  [Symbol.asyncIterator]() {
    return new EventIterator(this.#emitter, this.#eventName, this.#signal);
  }
}

class Emitter {
  #events = new Map();
  #maxListeners = DEFAULT_MAX_LISTENERS;

  constructor(options = {}) {
    this.#maxListeners = options.maxListeners ?? DEFAULT_MAX_LISTENERS;
  }

  async emit(eventName, value) {
    const event = this.#events.get(eventName);
    if (event === undefined) {
      if (eventName === 'error') throw value ?? new Error('Unhandled error');
      return;
    }
    // Updates replace the array to keep this snapshot stable during emit.
    const listeners = event.on;
    this.#dropOnce(eventName, event);
    let pending = null;
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i];
      try {
        const result = listener(value);
        if (result === null) continue;
        const type = typeof result;
        if (type !== 'object' && type !== 'function') continue;
        pending ??= [];
        pending.push(result);
      } catch (error) {
        pending ??= [];
        pending.push(Promise.reject(error));
      }
    }
    if (pending !== null) await Promise.all(pending);
  }

  #dropOnce(eventName, event) {
    if (event.once.size === 0) return;
    const remaining = [];
    const listeners = event.on;
    for (let i = 0; i < listeners.length; i++) {
      const listener = listeners[i];
      if (!event.once.has(listener)) remaining.push(listener);
    }
    if (remaining.length === 0) {
      this.#events.delete(eventName);
      return;
    }
    this.#events.set(eventName, { on: remaining, once: new Set() });
  }

  #addListener(eventName, listener, isOnce) {
    const event = this.#events.get(eventName);
    const count = event === undefined ? 0 : event.on.length;
    if (event !== undefined && event.on.includes(listener)) {
      throw new Error('Duplicate listeners detected');
    }
    if (count >= this.#maxListeners) {
      const max = String(this.#maxListeners);
      throw new Error(
        `MaxListenersExceededWarning: Possible memory leak. ` +
          `Current maxListeners is ${max}.`,
      );
    }
    if (event === undefined) {
      const once = new Set();
      if (isOnce) once.add(listener);
      this.#events.set(eventName, { on: [listener], once });
    } else {
      event.on = [...event.on, listener];
      if (isOnce) event.once.add(listener);
    }
  }

  on(eventName, listener) {
    this.#addListener(eventName, listener, false);
  }

  once(eventName, listener) {
    this.#addListener(eventName, listener, true);
  }

  off(eventName, listener) {
    if (listener === undefined || listener === null) {
      return void this.#events.delete(eventName);
    }
    const event = this.#events.get(eventName);
    if (event === undefined) return;
    const index = event.on.indexOf(listener);
    if (index === -1) return;
    if (event.on.length === 1) return void this.#events.delete(eventName);
    event.on = event.on.slice();
    event.on.splice(index, 1);
    event.once.delete(listener);
  }

  toPromise(eventName, signal) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
      if (!signal) return void this.once(eventName, resolve);
      let onEvent = null;
      const onAbort = () => {
        this.off(eventName, onEvent);
        reject(signal.reason);
      };
      onEvent = (value) => {
        // An earlier listener in the same emit snapshot may have aborted.
        if (signal.aborted) return;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      };
      this.once(eventName, onEvent);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  toAsyncIterable(eventName, signal) {
    return new EventIterable(this, eventName, signal);
  }

  clear(eventName) {
    if (eventName === undefined) return void this.#events.clear();
    this.#events.delete(eventName);
  }

  listeners(eventName) {
    if (eventName === undefined) throw new Error('Expected eventName');
    const event = this.#events.get(eventName);
    if (event === undefined) return [];
    return event.on.slice();
  }

  listenerCount(eventName) {
    if (eventName === undefined) throw new Error('Expected eventName');
    const event = this.#events.get(eventName);
    return event === undefined ? 0 : event.on.length;
  }

  eventNames() {
    const names = this.#events.keys();
    return Array.from(names);
  }
}

// http.js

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

// ip.js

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

// wait-queue.js

// Keep a direct link to each waiter so cancellation never scans the queue.
class WaitQueue {
  #head = null;
  #tail = null;
  #signals = null;
  size = 0;

  // One listener per signal, even when a whole batch shares cancellation.
  #abort = ({ target }) => {
    const waiters = this.#signals.get(target);
    if (!waiters) return;
    for (const waiter of waiters) this.#reject(waiter, target.reason);
  };

  wait(timeout, message, signal) {
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        signal,
        timer: null,
        prev: this.#tail,
        next: null,
      };
      if (signal) {
        this.#signals ??= new Map();
        let waiters = this.#signals.get(signal);
        if (!waiters) {
          signal.addEventListener('abort', this.#abort);
          waiters = new Set();
          this.#signals.set(signal, waiters);
        }
        waiters.add(waiter);
      }
      if (timeout > 0) {
        waiter.timer = setTimeout(() => {
          this.#reject(waiter, new Error(message));
        }, timeout);
      }
      if (this.#tail === null) this.#head = waiter;
      else this.#tail.next = waiter;
      this.#tail = waiter;
      this.size++;
    });
  }

  #remove(waiter) {
    const { prev, next, timer, signal } = waiter;
    waiter.resolve = null;
    waiter.reject = null;
    waiter.prev = null;
    waiter.next = null;
    if (prev === null) this.#head = next;
    else prev.next = next;
    if (next === null) this.#tail = prev;
    else next.prev = prev;
    this.size--;
    if (timer !== null) clearTimeout(timer);
    if (signal) {
      const waiters = this.#signals.get(signal);
      waiters.delete(waiter);
      if (waiters.size === 0) {
        this.#signals.delete(signal);
        signal.removeEventListener('abort', this.#abort);
      }
    }
  }

  #reject(waiter, reason) {
    const { reject, signal } = waiter;
    if (reject === null) return;
    this.#remove(waiter);
    reject(signal?.aborted ? signal.reason : reason);
  }

  cancelPending(reason = new DOMException('Wait cancelled', 'AbortError')) {
    while (this.#head !== null) this.#reject(this.#head, reason);
  }

  shift() {
    while (this.#head !== null) {
      const waiter = this.#head;
      const { signal, resolve } = waiter;
      // An earlier abort listener may release a slot during dispatch.
      if (signal?.aborted) {
        this.#reject(waiter, signal.reason);
        continue;
      }
      this.#remove(waiter);
      return resolve;
    }
    return null;
  }
}

// pool.js

class Lease {
  #resource = null;
  #release = null;

  constructor(resource, release) {
    this.#resource = resource;
    this.#release = release;
  }

  get resource() {
    return this.#resource;
  }

  release() {
    if (this.#release === null) {
      throw new Error('Pool: release already released');
    }
    const release = this.#release;
    this.#release = null;
    release();
  }
}

class Pool {
  #items = [];
  #resources = new Map();
  #queue = new WaitQueue();
  #leases = new WeakSet();
  #timeout;
  #maxPending;
  #current = 0;
  #available = 0;

  constructor({ timeout = 0, maxPending = Number.MAX_SAFE_INTEGER } = {}) {
    validateDuration(timeout, 'Pool timeout');
    if (!Number.isSafeInteger(maxPending) || maxPending < 0) {
      throw new TypeError('Pool maxPending must be a nonnegative safe integer');
    }
    this.#timeout = timeout;
    this.#maxPending = maxPending;
  }

  get pending() {
    return this.#queue.size;
  }

  cancelPending(reason) {
    this.#queue.cancelPending(reason);
  }

  next() {
    if (this.#available === 0) return null;
    return this.#nextFree().resource;
  }

  capture(signal) {
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (this.#items.length === 0) return null;
    if (this.#available === 0) {
      if (this.pending >= this.#maxPending) {
        return Promise.reject(new Error('Pool queue is full'));
      }
      return this.#queue.wait(this.#timeout, 'Pool next item timeout', signal);
    }
    const item = this.#nextFree();
    item.free = false;
    this.#available--;
    return this.#createLease(item);
  }

  async run(fn, signal) {
    const captured = this.capture(signal);
    const lease = await captured;
    if (lease === null) throw new Error('Pool is empty');
    try {
      // The signal may abort after a waiting capture got its lease.
      if (lease !== captured && signal?.aborted) throw signal.reason;
      return await fn(lease.resource);
    } finally {
      lease.release();
    }
  }

  release(lease) {
    if (!this.#leases.has(lease)) {
      throw new Error('Pool: release unexpected lease');
    }
    lease.release();
  }

  isFree(resource) {
    return this.#resources.get(resource)?.free === true;
  }

  add(resource) {
    if (this.#resources.has(resource)) throw new Error('Pool: add duplicates');
    const item = {
      resource,
      free: false,
      release: () => this.#releaseResource(item),
    };
    this.#items.push(item);
    this.#resources.set(resource, item);
    this.#releaseResource(item);
  }

  remove(resource) {
    const item = this.#resources.get(resource);
    if (!item) return false;
    this.#resources.delete(resource);
    if (item.free) this.#available--;
    // Only membership changes move entries in the round-robin array.
    const index = this.#items.indexOf(item);
    this.#items.splice(index, 1);
    if (index < this.#current) this.#current--;
    if (this.#current === this.#items.length) this.#current = 0;
    return true;
  }

  #nextFree() {
    // Called only while at least one item is free.
    const size = this.#items.length;
    let item;
    do {
      item = this.#items[this.#current++];
      if (this.#current === size) this.#current = 0;
    } while (!item.free);
    return item;
  }

  #createLease(item) {
    const lease = new Lease(item.resource, item.release);
    this.#leases.add(lease);
    return lease;
  }

  #releaseResource(item) {
    // A resource re-added under the same key has a different registration.
    if (this.#resources.get(item.resource) !== item) return;
    const resolve = this.#queue.shift();
    if (resolve !== null) return void resolve(this.#createLease(item));
    item.free = true;
    this.#available++;
  }
}

// result.js

const NO_DEFAULT = Symbol('NoDefault');

class Result {
  #value = null;
  #error = null;
  #failed = false;

  constructor(value, error) {
    const hasValue = arguments.length > 0;
    const hasError = arguments.length > 1;
    this.#value = hasValue ? value : null;
    this.#failed = hasError && error !== null;
    this.#error = this.#failed ? error : null;
  }

  static ok(value = null) {
    return new Result(value, null);
  }

  static fail(error) {
    const result = new Result();
    result.#failed = true;
    result.#error = arguments.length === 0 ? null : error;
    return result;
  }

  static from(fn) {
    try {
      const value = fn();
      return Result.ok(value);
    } catch (error) {
      return Result.fail(error);
    }
  }

  static async fromAsync(fn) {
    try {
      const value = await fn();
      return Result.ok(value);
    } catch (error) {
      return Result.fail(error);
    }
  }

  get value() {
    return this.#value;
  }

  get error() {
    return this.#error;
  }

  get ok() {
    return !this.#failed;
  }

  match({ ok, fail }) {
    if (this.#failed) return fail(this.#error);
    return ok(this.#value);
  }

  [Symbol.toPrimitive]() {
    return !this.#failed;
  }

  unwrap(defaultValue = NO_DEFAULT) {
    if (!this.#failed) return this.#value;
    if (defaultValue === NO_DEFAULT) throw this.#error;
    return defaultValue;
  }

  map(fn) {
    if (this.#failed) return this;
    return Result.from(() => fn(this.#value));
  }
}

// semaphore.js

class Semaphore {
  #queue = new WaitQueue();
  #counter;
  #concurrency;
  #size;
  #timeout;

  constructor({ concurrency, size = 0, timeout = 0 }) {
    if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
      throw new TypeError(
        'Semaphore concurrency must be a positive safe integer',
      );
    }
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new TypeError('Semaphore size must be a nonnegative safe integer');
    }
    validateDuration(timeout, 'Semaphore timeout');
    this.#concurrency = concurrency;
    this.#counter = concurrency;
    this.#timeout = timeout;
    this.#size = size;
  }

  get concurrency() {
    return this.#concurrency;
  }

  get size() {
    return this.#size;
  }

  get timeout() {
    return this.#timeout;
  }

  get counter() {
    return this.#counter;
  }

  get pending() {
    return this.#queue.size;
  }

  get empty() {
    return this.#counter === this.#concurrency;
  }

  take(signal) {
    if (signal?.aborted) throw signal.reason;
    if (this.#counter > 0) {
      this.#counter--;
      return null;
    }
    if (this.pending >= this.#size) {
      throw new Error('Semaphore queue is full');
    }
    return this.#queue.wait(this.#timeout, 'Semaphore timeout', signal);
  }

  enter(signal) {
    try {
      return this.take(signal) ?? Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  cancelPending(reason) {
    this.#queue.cancelPending(reason);
  }

  leave() {
    const resolve = this.#queue.shift();
    if (resolve !== null) return void resolve();
    if (this.#counter === this.#concurrency) {
      throw new Error('Semaphore over-release');
    }
    this.#counter++;
  }

  async run(fn, signal) {
    const wait = this.take(signal);
    if (wait) await wait;
    try {
      // The signal may abort after the slot was handed over.
      if (signal?.aborted) throw signal.reason;
      return await fn();
    } finally {
      this.leave();
    }
  }
}

// keyed-semaphore.js

// A key is tracked only while one of its permits is held, so idle keys
// leave nothing behind.
class KeyedSemaphore {
  #semaphores = new Map();
  #options = null;

  constructor(options) {
    if (options === undefined) return;
    const { concurrency, size = 0, timeout = 0 } = options;
    this.#options = { concurrency, size, timeout };
    // Invalid defaults fail here, not at the first take
    this.#create();
  }

  // The options of a key replace the defaults as a whole
  #create(options) {
    const selected = options ?? this.#options;
    if (selected === null) {
      throw new TypeError('Semaphore options are required');
    }
    return new Semaphore(selected);
  }

  get count() {
    return this.#semaphores.size;
  }

  get(key) {
    return this.#semaphores.get(key);
  }

  // Options apply when the key starts being tracked, a tracked key keeps
  // the options it started with
  take(key, signal, options) {
    const semaphores = this.#semaphores;
    let semaphore = semaphores.get(key);
    if (semaphore) return semaphore.take(signal);
    if (signal?.aborted) throw signal.reason;
    semaphore = this.#create(options);
    semaphores.set(key, semaphore);
    return semaphore.take(signal);
  }

  enter(key, signal, options) {
    try {
      return this.take(key, signal, options) ?? Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  cancelPending(reason) {
    for (const semaphore of this.#semaphores.values()) {
      semaphore.cancelPending(reason);
    }
  }

  leave(key) {
    const semaphores = this.#semaphores;
    const semaphore = semaphores.get(key);
    if (!semaphore) throw new Error('Semaphore over-release');
    semaphore.leave();
    if (semaphore.empty) semaphores.delete(key);
  }

  async run(key, fn, signal, options) {
    const wait = this.take(key, signal, options);
    if (wait) await wait;
    try {
      // The signal may abort after the slot was handed over.
      if (signal?.aborted) throw signal.reason;
      return await fn();
    } finally {
      this.leave(key);
    }
  }
}

// token-bucket.js

// The level is kept in thousandths of a token: with integer rates, costs
// and millisecond timestamps every step is exact, so nothing drifts.
const TOKEN_SCALE = 1000;

// A time further behind the latest one means that the clock was set back
const CLOCK_RESET_MS = 60000;

class TokenBucket {
  // Any fraction: V8 then keeps the fields that `take` reads as doubles. A
  // field that starts as undefined is slower to read and to write
  #rate = 0.5;
  #limit = 0.5;
  #level = 0.5;
  #time = 0;
  #capacity = 0;

  constructor({ rate, capacity, now = Date.now() }) {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new TypeError('TokenBucket rate must be a positive finite number');
    }
    // At least one token, or the default cost could never be taken
    const byRate = rate > 1 ? rate : 1;
    const size = capacity === undefined ? byRate : capacity;
    const limit = Number.isFinite(size) ? size * TOKEN_SCALE : 0;
    if (limit <= 0 || limit === Infinity) {
      throw new TypeError(
        'TokenBucket capacity must be a positive finite number',
      );
    }
    if (!Number.isFinite(now)) {
      throw new TypeError('TokenBucket now must be a finite number');
    }
    this.#rate = rate;
    this.#capacity = size;
    this.#limit = limit;
    this.#level = limit;
    this.#time = now;
  }

  get tokens() {
    return Math.min(this.#capacity, this.#level / TOKEN_SCALE);
  }

  take(cost = 1, now = Date.now()) {
    if (!Number.isFinite(cost) || cost < 0) {
      throw new TypeError(
        'TokenBucket cost must be a nonnegative finite number',
      );
    }
    if (!Number.isFinite(now)) {
      throw new TypeError('TokenBucket now must be a finite number');
    }
    // An earlier time adds nothing. It becomes the new reference only after
    // a clock reset, or the same interval would be refilled again
    const elapsed = now - this.#time;
    let level = this.#level;
    if (elapsed > 0) {
      this.#time = now;
      level += elapsed * this.#rate;
      if (level > this.#limit) level = this.#limit;
    } else if (elapsed < -CLOCK_RESET_MS) {
      this.#time = now;
    }
    const left = level - cost * TOKEN_SCALE;
    const isTaken = left >= 0;
    this.#level = isTaken ? left : level;
    return isTaken;
  }
}

// units.js

const SIZE_UNITS = ['KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

const bytesToSize = (bytes) => {
  if (bytes === 0) return '0';
  const exp = Math.floor(Math.log(bytes) / Math.log(1000));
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

// deque.js

class Deque {
  #buffer = new CircularBuffer();

  get size() {
    return this.#buffer.size;
  }

  static fromArray(values) {
    const deque = new Deque();
    deque.#buffer = CircularBuffer.fromArray(values);
    return deque;
  }

  unshift(value = undefined) {
    this.#buffer.unshift(value);
  }

  push(value = undefined) {
    this.#buffer.push(value);
  }

  shift() {
    return this.#buffer.shift();
  }

  pop() {
    return this.#buffer.pop();
  }

  isEmpty() {
    return this.#buffer.isEmpty();
  }

  includes(value) {
    return this.#buffer.includes(value);
  }

  every(fn) {
    return this.#buffer.every(fn);
  }

  reduce(fn, ...rest) {
    return this.#buffer.reduce(fn, ...rest);
  }

  clear() {
    this.#buffer.clear();
  }

  toArray() {
    return this.#buffer.toArray();
  }

  [Symbol.iterator]() {
    return this.#buffer[Symbol.iterator]();
  }
}

// queue.js

class Queue {
  #buffer = new CircularBuffer();

  get size() {
    return this.#buffer.size;
  }

  static fromArray(values) {
    const queue = new Queue();
    queue.#buffer = CircularBuffer.fromArray(values);
    return queue;
  }

  enqueue(value = undefined) {
    this.#buffer.push(value);
  }

  dequeue() {
    return this.#buffer.shift();
  }

  peek() {
    return this.#buffer.at(0);
  }

  isEmpty() {
    return this.#buffer.isEmpty();
  }

  includes(value) {
    return this.#buffer.includes(value);
  }

  clear() {
    this.#buffer.clear();
  }

  toArray() {
    return this.#buffer.toArray();
  }

  [Symbol.iterator]() {
    return this.#buffer[Symbol.iterator]();
  }
}

// stack.js

class Stack {
  #buffer = new CircularBuffer();

  get size() {
    return this.#buffer.size;
  }

  static fromArray(values) {
    const stack = new Stack();
    stack.#buffer = CircularBuffer.fromArray(values);
    return stack;
  }

  push(value = undefined) {
    this.#buffer.push(value);
  }

  pop() {
    return this.#buffer.pop();
  }

  peek() {
    return this.#buffer.at(-1);
  }

  isEmpty() {
    return this.#buffer.isEmpty();
  }

  includes(value) {
    return this.#buffer.includes(value);
  }

  every(fn) {
    return this.#buffer.every(fn);
  }

  reduce(fn, ...rest) {
    return this.#buffer.reduce(fn, ...rest);
  }

  clear() {
    this.#buffer.clear();
  }

  toArray() {
    return this.#buffer.toArray();
  }

  [Symbol.iterator]() {
    return this.#buffer[Symbol.iterator]();
  }
}

// list.js

const compareAsc = (a, b) => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

const clampIndex = (index, size) => {
  const at = index < 0 ? index + size : index;
  if (at < 0) return 0;
  return at > size ? size : at;
};

class ListNode {
  static fromArray(values) {
    const { length } = values;
    if (length === 0) return { head: null, tail: null, size: 0 };
    const head = new ListNode(values[0]);
    let tail = head;
    for (let i = 1; i < length; i++) {
      const node = new ListNode(values[i]);
      node.prev = tail;
      tail.next = node;
      tail = node;
    }
    return { head, tail, size: length };
  }

  static copy(node, count) {
    if (!Number.isInteger(count) || count <= 0) {
      return { head: null, tail: null, next: node, size: 0 };
    }
    const head = new ListNode(node.value);
    let tail = head;
    let current = node.next;
    for (let i = 1; i < count; i++) {
      const copied = new ListNode(current.value);
      copied.prev = tail;
      tail.next = copied;
      tail = copied;
      current = current.next;
    }
    return { head, tail, next: current, size: count };
  }

  static link(left, right) {
    if (left !== null) left.next = right;
    if (right !== null) right.prev = left;
  }

  static create(value, prev = null, next = null) {
    const node = new ListNode(value);
    node.prev = prev;
    node.next = next;
    if (prev !== null) prev.next = node;
    if (next !== null) next.prev = node;
    return node;
  }

  constructor(value = undefined) {
    this.value = value;
    this.prev = null;
    this.next = null;
  }

  append(value = undefined) {
    return ListNode.create(value, this, this.next);
  }

  prepend(value = undefined) {
    return ListNode.create(value, this.prev, this);
  }

  unlink() {
    const prev = this.prev;
    const next = this.next;
    if (prev !== null) prev.next = next;
    if (next !== null) next.prev = prev;
    this.prev = null;
    this.next = null;
    return { prev, next };
  }

  seek(n = 0) {
    if (!Number.isInteger(n)) return null;
    let node = this;
    if (n > 0) {
      for (let i = 0; i < n && node !== null; i++) node = node.next;
    } else if (n < 0) {
      for (let i = 0; i > n && node !== null; i--) node = node.prev;
    }
    return node;
  }
}

class List {
  #head = null;
  #tail = null;
  #size = 0;

  static #create(head, tail, size) {
    const list = new List();
    list.#head = head;
    list.#tail = tail;
    list.#size = size;
    return list;
  }

  get size() {
    return this.#size;
  }

  static of(...values) {
    return List.fromArray(values);
  }

  static fromArray(values) {
    const { head, tail, size } = ListNode.fromArray(values);
    return List.#create(head, tail, size);
  }

  static merge(...lists) {
    const result = new List();
    const { length } = lists;
    for (let i = 0; i < length; i++) {
      let node = lists[i].#head;
      while (node !== null) {
        result.#push(node.value);
        node = node.next;
      }
    }
    return result;
  }

  #nodeAt(index) {
    if (!Number.isInteger(index)) return null;
    const size = this.#size;
    const at = index < 0 ? index + size : index;
    if (at < 0 || at >= size) return null;
    const fromEnd = size - 1 - at;
    if (at <= fromEnd) {
      let node = this.#head;
      for (let i = 0; i < at; i++) node = node.next;
      return node;
    }
    let node = this.#tail;
    for (let i = 0; i < fromEnd; i++) node = node.prev;
    return node;
  }

  #detachRange(first, last, count) {
    const prev = first.prev;
    const next = last.next;
    if (prev === null) this.#head = next;
    else prev.next = next;
    if (next === null) this.#tail = prev;
    else next.prev = prev;
    first.prev = null;
    last.next = null;
    this.#size -= count;
  }

  // `before === null` attaches the chain at the tail
  #attach(head, tail, count, before) {
    const prev = before === null ? this.#tail : before.prev;
    if (prev === null) {
      this.#head = head;
    } else {
      prev.next = head;
      head.prev = prev;
    }
    if (before === null) {
      this.#tail = tail;
    } else {
      tail.next = before;
      before.prev = tail;
    }
    this.#size += count;
  }

  #push(value) {
    const item = new ListNode(value);
    this.#attach(item, item, 1, null);
  }

  static #copyFrom(node, count) {
    const { head, tail, size } = ListNode.copy(node, count);
    return List.#create(head, tail, size);
  }

  append(...values) {
    if (values.length === 0) return;
    const { head, tail, size } = ListNode.fromArray(values);
    this.#attach(head, tail, size, null);
  }

  prepend(...values) {
    if (values.length === 0) return;
    const { head, tail, size } = ListNode.fromArray(values);
    this.#attach(head, tail, size, this.#head);
  }

  insert(index, ...values) {
    if (!Number.isInteger(index)) return;
    const { length } = values;
    if (length === 0) return;
    const size = this.#size;
    const at = clampIndex(index, size);
    const { head, tail } = ListNode.fromArray(values);
    const before = at === size ? null : this.#nodeAt(at);
    this.#attach(head, tail, length, before);
  }

  delete(index, count = 1) {
    if (!Number.isInteger(index)) return;
    if (!Number.isInteger(count) || count <= 0) return;
    const size = this.#size;
    const from = index < 0 ? index + size : index;
    if (from < 0 || from >= size) return;
    const actual = Math.min(count, size - from);
    const first = this.#nodeAt(from);
    let last = first;
    for (let i = 1; i < actual; i++) last = last.next;
    this.#detachRange(first, last, actual);
  }

  at(index) {
    const node = this.#nodeAt(index);
    return node === null ? undefined : node.value;
  }

  set(index, value) {
    const node = this.#nodeAt(index);
    if (node !== null) node.value = value;
  }

  drop(n) {
    if (!Number.isInteger(n) || n === 0) return;
    const size = this.#size;
    if (size === 0) return;
    if (n > 0) {
      if (n >= size) return void this.clear();
      const lastDropped = this.#nodeAt(n - 1);
      this.#detachRange(this.#head, lastDropped, n);
      return;
    }
    const count = -n;
    if (count >= size) return void this.clear();
    const firstDropped = this.#nodeAt(size - count);
    this.#detachRange(firstDropped, this.#tail, count);
  }

  take(n) {
    if (!Number.isInteger(n) || n === 0) return null;
    const size = this.#size;
    if (size === 0) return null;
    if (n > 0) {
      const count = Math.min(n, size);
      return List.#copyFrom(this.#head, count);
    }
    const count = Math.min(-n, size);
    const firstTaken = this.#nodeAt(size - count);
    return List.#copyFrom(firstTaken, count);
  }

  slice(start = 0, end) {
    if (!Number.isInteger(start)) return null;
    if (end !== undefined && !Number.isInteger(end)) return null;
    const size = this.#size;
    const from = clampIndex(start, size);
    const to = end === undefined ? size : clampIndex(end, size);
    if (from >= to) return null;
    const first = this.#nodeAt(from);
    return List.#copyFrom(first, to - from);
  }

  rotate(n = 1) {
    const size = this.#size;
    if (size <= 1 || !Number.isInteger(n)) return;
    const steps = ((n % size) + size) % size;
    if (steps === 0) return;
    const node = this.#nodeAt(steps);
    const head = this.#head;
    const tail = this.#tail;
    const prev = node.prev;
    tail.next = head;
    head.prev = tail;
    node.prev = null;
    prev.next = null;
    this.#head = node;
    this.#tail = prev;
  }

  swap(i, j) {
    const nodeI = this.#nodeAt(i);
    const nodeJ = this.#nodeAt(j);
    if (nodeI === null || nodeJ === null) return;
    const value = nodeI.value;
    nodeI.value = nodeJ.value;
    nodeJ.value = value;
  }

  move(from, to) {
    if (!Number.isInteger(from) || !Number.isInteger(to)) return;
    const size = this.#size;
    const f = from < 0 ? from + size : from;
    const t = to < 0 ? to + size : to;
    if (f < 0 || f >= size || t < 0 || t >= size || f === t) return;
    const node = this.#nodeAt(f);
    let before = null;
    if (t < size - 1) {
      const beforeIndex = f < t ? t + 1 : t;
      before = this.#nodeAt(beforeIndex);
    }
    this.#detachRange(node, node, 1);
    this.#attach(node, node, 1, before);
  }

  splitAt(index) {
    const size = this.#size;
    const at = Number.isInteger(index) ? clampIndex(index, size) : 0;
    const splitNode = this.#nodeAt(at);
    const before = List.#copyFrom(this.#head, at);
    const after = List.#copyFrom(splitNode, size - at);
    return { before, after };
  }

  groupBy(getKey) {
    const groups = new Map();
    let node = this.#head;
    while (node !== null) {
      const key = getKey(node.value);
      let group = groups.get(key);
      if (group === undefined) {
        group = new List();
        groups.set(key, group);
      }
      group.#push(node.value);
      node = node.next;
    }
    return groups;
  }

  includes(value) {
    if (Number.isNaN(value)) return this.some(Number.isNaN);
    return this.indexOf(value) !== -1;
  }

  indexOf(value) {
    let node = this.#head;
    let index = 0;
    while (node !== null) {
      if (node.value === value) return index;
      node = node.next;
      index++;
    }
    return -1;
  }

  lastIndexOf(value) {
    let node = this.#tail;
    let index = this.#size - 1;
    while (node !== null) {
      if (node.value === value) return index;
      node = node.prev;
      index--;
    }
    return -1;
  }

  remove(...values) {
    const { length } = values;
    if (length === 0) return 0;
    let removed = 0;
    let node = this.#head;
    if (length === 1) {
      const target = values[0];
      while (node !== null) {
        const next = node.next;
        if (node.value === target) {
          this.#detachRange(node, node, 1);
          removed++;
        }
        node = next;
      }
      return removed;
    }
    while (node !== null) {
      const next = node.next;
      for (let i = 0; i < length; i++) {
        if (node.value === values[i]) {
          this.#detachRange(node, node, 1);
          removed++;
          break;
        }
      }
      node = next;
    }
    return removed;
  }

  replace(oldValue, newValue) {
    let node = this.#head;
    while (node !== null) {
      if (node.value === oldValue) {
        node.value = newValue;
      }
      node = node.next;
    }
  }

  reverse() {
    let node = this.#head;
    this.#head = this.#tail;
    this.#tail = node;
    while (node !== null) {
      const next = node.next;
      node.next = node.prev;
      node.prev = next;
      node = next;
    }
  }

  toReversed() {
    let node = this.#tail;
    if (node === null) return new List();
    const head = new ListNode(node.value);
    let tail = head;
    node = node.prev;
    while (node !== null) {
      const copied = new ListNode(node.value);
      copied.prev = tail;
      tail.next = copied;
      tail = copied;
      node = node.prev;
    }
    return List.#create(head, tail, this.#size);
  }

  sort(compare) {
    const array = this.toArray();
    array.sort(compare);
    const { length } = array;
    let node = this.#head;
    for (let i = 0; i < length; i++) {
      node.value = array[i];
      node = node.next;
    }
  }

  toSorted(compare) {
    const array = this.toArray();
    array.sort(compare);
    return List.fromArray(array);
  }

  map(fn) {
    const result = new List();
    const size = this.#size;
    let node = this.#head;
    for (let index = 0; index < size; index++) {
      result.#push(fn(node.value, index));
      node = node.next;
    }
    return result;
  }

  flatMap(fn) {
    const result = new List();
    let node = this.#head;
    while (node !== null) {
      for (const value of fn(node.value)) result.#push(value);
      node = node.next;
    }
    return result;
  }

  filter(fn) {
    const result = new List();
    let node = this.#head;
    let index = 0;
    while (node !== null) {
      const value = node.value;
      if (fn(value, index)) result.#push(value);
      node = node.next;
      index++;
    }
    return result;
  }

  reduce(fn, ...rest) {
    let node = this.#head;
    let index = 0;
    let acc = rest[0];
    if (rest.length === 0) {
      if (node === null) throw new TypeError('List is empty');
      acc = node.value;
      node = node.next;
      index = 1;
    }
    while (node !== null) {
      acc = fn(acc, node.value, index);
      node = node.next;
      index++;
    }
    return acc;
  }

  some(fn) {
    return this.findIndex(fn) !== -1;
  }

  every(fn) {
    let node = this.#head;
    let index = 0;
    while (node !== null) {
      if (!fn(node.value, index)) return false;
      node = node.next;
      index++;
    }
    return true;
  }

  find(fn) {
    const result = undefined;
    let node = this.#head;
    let index = 0;
    while (node !== null) {
      const value = node.value;
      if (fn(value, index)) return value;
      node = node.next;
      index++;
    }
    return result;
  }

  findIndex(fn) {
    let node = this.#head;
    let index = 0;
    while (node !== null) {
      if (fn(node.value, index)) return index;
      node = node.next;
      index++;
    }
    return -1;
  }

  sum(fn) {
    let total = 0;
    let node = this.#head;
    if (fn !== undefined) {
      while (node !== null) {
        total += fn(node.value);
        node = node.next;
      }
      return total;
    }
    while (node !== null) {
      total += node.value;
      node = node.next;
    }
    return total;
  }

  avg(fn) {
    const size = this.#size;
    return size === 0 ? 0 : this.sum(fn) / size;
  }

  min(compare = compareAsc) {
    let result = undefined;
    let node = this.#head;
    if (node === null) return result;
    result = node.value;
    node = node.next;
    while (node !== null) {
      if (compare(node.value, result) < 0) result = node.value;
      node = node.next;
    }
    return result;
  }

  max(compare = compareAsc) {
    let result = undefined;
    let node = this.#head;
    if (node === null) return result;
    result = node.value;
    node = node.next;
    while (node !== null) {
      if (compare(node.value, result) > 0) result = node.value;
      node = node.next;
    }
    return result;
  }

  isEmpty() {
    return this.#size === 0;
  }

  clear() {
    this.#head = null;
    this.#tail = null;
    this.#size = 0;
  }

  toArray() {
    const size = this.#size;
    const array = new Array(size);
    let node = this.#head;
    for (let i = 0; i < size; i++) {
      array[i] = node.value;
      node = node.next;
    }
    return array;
  }

  clone() {
    return List.#copyFrom(this.#head, this.#size);
  }

  [Symbol.iterator]() {
    let node = this.#head;
    return {
      next() {
        if (node === null) return { done: true, value: undefined };
        const value = node.value;
        node = node.next;
        return { done: false, value };
      },
      [Symbol.iterator]() {
        return this;
      },
    };
  }
}

// cons-list.js

class ConsList {
  #value = undefined;
  #next = null;
  #size = 0;

  static #EMPTY = new ConsList();

  constructor(value = undefined, next = null, size = 0) {
    this.#value = value;
    this.#next = next;
    this.#size = size;
  }

  static get empty() {
    return ConsList.#EMPTY;
  }

  static of(...values) {
    return ConsList.fromArray(values);
  }

  static fromArray(values) {
    return ConsList.#prependAll(values, ConsList.empty);
  }

  static #prependAll(values, list) {
    let result = list;
    for (let i = values.length - 1; i >= 0; i--) {
      result = result.prepend(values[i]);
    }
    return result;
  }

  static fromIterable(iterable) {
    const values = Array.from(iterable);
    return ConsList.fromArray(values);
  }

  static merge(...lists) {
    const count = lists.length;
    if (count === 0) return ConsList.empty;
    let result = lists[count - 1];
    for (let i = count - 2; i >= 0; i--) {
      const list = lists[i];
      if (list.isEmpty()) continue;
      if (result.isEmpty()) {
        result = list;
        continue;
      }
      const values = list.toArray();
      result = ConsList.#prependAll(values, result);
    }
    return result;
  }

  get value() {
    return this.#value;
  }

  get tail() {
    if (this.#next === null) return ConsList.empty;
    return this.#next;
  }

  get size() {
    return this.#size;
  }

  isEmpty() {
    return this.#size === 0;
  }

  prepend(value = undefined) {
    const next = this.isEmpty() ? null : this;
    return new ConsList(value, next, this.#size + 1);
  }

  uncons() {
    return { value: this.#value, tail: this.tail };
  }

  equals(other) {
    if (this === other) return true;
    if (!(other instanceof ConsList)) return false;
    const size = this.#size;
    if (size !== other.#size) return false;
    let current = this;
    let compared = other;
    for (let i = 0; i < size; i++) {
      if (current.#value !== compared.#value) return false;
      current = current.#next;
      compared = compared.#next;
    }
    return true;
  }

  includes(value) {
    if (Number.isNaN(value)) return this.some(Number.isNaN);
    return !this.member(value).isEmpty();
  }

  member(value) {
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      if (current.#value === value) return current;
      current = current.#next;
    }
    return ConsList.empty;
  }

  toReversed() {
    let result = ConsList.empty;
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      result = result.prepend(current.#value);
      current = current.#next;
    }
    return result;
  }

  map(fn) {
    const size = this.#size;
    const values = new Array(size);
    let current = this;
    for (let i = 0; i < size; i++) {
      values[i] = fn(current.#value, i);
      current = current.#next;
    }
    return ConsList.fromArray(values);
  }

  filter(fn) {
    const values = [];
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      const value = current.#value;
      if (fn(value, i)) values.push(value);
      current = current.#next;
    }
    return ConsList.fromArray(values);
  }

  find(fn) {
    const result = undefined;
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      const value = current.#value;
      if (fn(value, i)) return value;
      current = current.#next;
    }
    return result;
  }

  some(fn) {
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      if (fn(current.#value, i)) return true;
      current = current.#next;
    }
    return false;
  }

  every(fn) {
    let current = this;
    for (let i = 0; i < this.#size; i++) {
      if (!fn(current.#value, i)) return false;
      current = current.#next;
    }
    return true;
  }

  reduce(fn, ...rest) {
    const size = this.#size;
    let current = this;
    const hasInitial = rest.length > 0;
    let index = 0;
    let result = hasInitial ? rest[0] : undefined;
    if (!hasInitial) {
      if (size === 0) throw new TypeError('ConsList is empty');
      result = current.#value;
      current = current.#next;
      index = 1;
    }
    for (; index < size; index++) {
      result = fn(result, current.#value, index);
      current = current.#next;
    }
    return result;
  }

  toArray() {
    const size = this.#size;
    const result = new Array(size);
    let current = this;
    for (let i = 0; i < size; i++) {
      result[i] = current.#value;
      current = current.#next;
    }
    return result;
  }

  [Symbol.iterator]() {
    let current = this;
    let remaining = this.#size;
    return {
      next: () => {
        if (remaining === 0) return { done: true, value: undefined };
        const value = current.#value;
        current = current.#next;
        remaining--;
        return { done: false, value };
      },
      [Symbol.iterator]() {
        return this;
      },
    };
  }
}

const cons = (value, tail = ConsList.empty) => tail.prepend(value);
const uncons = (list) => list.uncons();

// trie.js

const VALUE = Symbol('value');

// for-in instead of Object.keys to avoid allocating an array
const hasChildren = (node) => {
  for (const key in node) {
    if (node[key] !== undefined) return true;
  }
  return false;
};

class Trie {
  #root = Object.create(null);
  #size = 0;

  get size() {
    return this.#size;
  }

  insert(word, ...args) {
    if (typeof word !== 'string') {
      throw new TypeError('Word must be a string');
    }
    const value = args.length === 0 ? true : args[0];
    let node = this.#root;
    for (let i = 0; i < word.length; i++) {
      const char = word[i];
      let child = node[char];
      if (child === undefined) {
        child = Object.create(null);
        node[char] = child;
      }
      node = child;
    }
    if (!Object.hasOwn(node, VALUE)) this.#size++;
    node[VALUE] = value;
    return this;
  }

  delete(word) {
    if (typeof word !== 'string') return false;
    const path = [];
    let node = this.#root;
    for (let i = 0; i < word.length; i++) {
      const char = word[i];
      const child = node[char];
      if (child === undefined) return false;
      path.push(node, char);
      node = child;
    }
    if (!Object.hasOwn(node, VALUE)) return false;
    Reflect.deleteProperty(node, VALUE);
    this.#size--;
    for (let i = path.length - 2; i >= 0; i -= 2) {
      const parent = path[i];
      const char = path[i + 1];
      const child = parent[char];
      if (Object.hasOwn(child, VALUE)) break;
      if (hasChildren(child)) break;
      Reflect.deleteProperty(parent, char);
    }
    return true;
  }

  clear() {
    this.#root = Object.create(null);
    this.#size = 0;
  }

  isEmpty() {
    return this.#size === 0;
  }

  has(word) {
    const node = this.#find(word);
    return node !== null && Object.hasOwn(node, VALUE);
  }

  get(word) {
    const node = this.#find(word);
    return node === null ? undefined : node[VALUE];
  }

  complete(prefix) {
    const node = this.#find(prefix);
    if (node === null) return [];
    return this.#collect(node, prefix);
  }

  #find(word) {
    if (typeof word !== 'string') return null;
    let node = this.#root;
    for (let i = 0; i < word.length; i++) {
      const char = word[i];
      node = node[char];
      if (node === undefined) return null;
    }
    return node;
  }

  #collect(node, path, words = []) {
    if (Object.hasOwn(node, VALUE)) words.push(path);
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i++) {
      const char = keys[i];
      this.#collect(node[char], `${path}${char}`, words);
    }
    return words;
  }
}

// unrolled.js

class UnrolledNode {
  constructor(size) {
    this.length = 0;
    this.size = size;
    this.buffer = new Array(size);
    this.readIndex = 0;
    this.writeIndex = 0;
    this.next = null;
  }

  reset() {
    this.readIndex = 0;
    this.writeIndex = 0;
    this.length = 0;
    this.next = null;
  }

  clear() {
    const buffer = this.buffer;
    const end = this.writeIndex;
    for (let i = this.readIndex; i < end; i++) {
      buffer[i] = undefined;
    }
    this.reset();
  }

  enqueue(item) {
    if (this.writeIndex >= this.size) return false;
    this.buffer[this.writeIndex++] = item;
    this.length++;
    return true;
  }

  dequeue() {
    let item = undefined;
    if (this.length === 0) return item;
    const index = this.readIndex++;
    item = this.buffer[index];
    this.buffer[index] = undefined;
    this.length--;
    return item;
  }
}

class NodePool {
  instances = [];

  constructor(count, factory) {
    this.count = count;
    this.factory = factory;
  }

  acquire() {
    return this.instances.pop() ?? this.factory();
  }

  release(instance) {
    const { instances, count } = this;
    if (instances.length < count) instances.push(instance);
  }
}

class UnrolledList {
  #size = 0;
  #head = null;
  #tail = null;
  #pool = null;

  constructor(options = {}) {
    const { nodeSize = 1024, poolSize = 2 } = options;
    if (!Number.isInteger(nodeSize) || nodeSize <= 0 || nodeSize > 0xffffffff) {
      throw new RangeError(
        'UnrolledList nodeSize must be a positive array length',
      );
    }
    if (!Number.isSafeInteger(poolSize) || poolSize < 0) {
      throw new RangeError(
        'UnrolledList poolSize must be a nonnegative integer',
      );
    }
    const pool = new NodePool(poolSize, () => new UnrolledNode(nodeSize));
    this.#pool = pool;
    const node = pool.acquire();
    this.#head = node;
    this.#tail = node;
  }

  get size() {
    return this.#size;
  }

  static fromArray(values, options) {
    const list = new UnrolledList(options);
    const { length } = values;
    for (let i = 0; i < length; i++) list.enqueue(values[i]);
    return list;
  }

  enqueue(item) {
    const head = this.#head;
    if (!head.enqueue(item)) {
      const node = this.#pool.acquire();
      head.next = node;
      this.#head = node;
      node.enqueue(item);
    }
    this.#size++;
  }

  dequeue() {
    let item;
    if (this.#size > 0) {
      const tail = this.#tail;
      item = tail.dequeue();
      this.#size--;
      if (tail.length === 0) {
        const next = tail.next;
        if (next !== null) {
          this.#tail = next;
          this.#pool.release(tail);
        }
        tail.reset();
      }
    }
    return item;
  }

  peek() {
    let item = undefined;
    if (this.#size > 0) {
      const tail = this.#tail;
      item = tail.buffer[tail.readIndex];
    }
    return item;
  }

  isEmpty() {
    return this.#size === 0;
  }

  includes(value) {
    const findNaN = Number.isNaN(value);
    for (let node = this.#tail; node !== null; node = node.next) {
      const { buffer, readIndex, writeIndex } = node;
      for (let i = readIndex; i < writeIndex; i++) {
        const item = buffer[i];
        if (item === value || (findNaN && Number.isNaN(item))) return true;
      }
    }
    return false;
  }

  toArray() {
    const result = new Array(this.#size);
    let index = 0;
    for (let node = this.#tail; node !== null; node = node.next) {
      const { buffer, readIndex, writeIndex } = node;
      for (let i = readIndex; i < writeIndex; i++) result[index++] = buffer[i];
    }
    return result;
  }

  [Symbol.iterator]() {
    let node = this.#tail;
    let index = node.readIndex;
    return {
      next() {
        if (node === null) return { done: true, value: undefined };
        if (index >= node.writeIndex) {
          node = node.next;
          if (node === null) return { done: true, value: undefined };
          index = node.readIndex;
        }
        return { done: false, value: node.buffer[index++] };
      },
      [Symbol.iterator]() {
        return this;
      },
    };
  }

  clear() {
    const pool = this.#pool;
    let node = this.#tail.next;
    this.#tail.clear();
    while (node !== null) {
      const next = node.next;
      node.clear();
      pool.release(node);
      node = next;
    }
    this.#head = this.#tail;
    this.#size = 0;
  }
}

// struct.js

const typeOf = (value) => {
  if (value === undefined) return 'unknown';
  if (value === null) return 'ref';
  if (Array.isArray(value)) return 'array';
  return typeof value;
};

const matchesType = (expected, value) => {
  if (expected === 'unknown') return true;
  if (expected === 'ref') {
    const type = typeof value;
    return type === 'object' || type === 'function';
  }
  return typeOf(value) === expected;
};

const createDefault = (type, value) => {
  if (type === 'array') return value.slice();
  if (type === 'object') return { ...value };
  return value;
};

class Struct {
  static immutable(className, defaults) {
    return Struct.#build(className, defaults, false);
  }

  static mutable(className, defaults) {
    return Struct.#build(className, defaults, true);
  }

  static #build(className, defaults, isMutable) {
    const fields = Object.keys(defaults);
    const schema = Object.create(null);
    for (let i = 0; i < fields.length; i++) {
      const key = fields[i];
      schema[key] = typeOf(defaults[key]);
    }
    Object.freeze(schema);

    const validate = (data) => {
      const keys = Object.keys(data);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const expected = schema[key];
        if (expected === undefined) {
          throw new TypeError(`Unknown field "${key}"`);
        }
        const value = data[key];
        if (!matchesType(expected, value)) {
          const actual = typeOf(value);
          throw new TypeError(
            `Invalid type for "${key}": expected ${expected}, got ${actual}`,
          );
        }
      }
    };

    const { [className]: Entity } = {
      [className]: class {
        static fields = fields.slice();
        static schema = schema;
        static mutable = isMutable;

        constructor(data = {}) {
          validate(data);
          for (let i = 0; i < fields.length; i++) {
            const key = fields[i];
            this[key] = Object.hasOwn(data, key)
              ? data[key]
              : createDefault(schema[key], defaults[key]);
          }
          if (isMutable) Object.seal(this);
          else Object.freeze(this);
        }

        static create(data) {
          return new Entity(data);
        }

        update(updates) {
          if (!isMutable) {
            throw new Error(
              'Cannot update immutable Struct, use fork or branch',
            );
          }
          validate(updates);
          return Object.assign(this, updates);
        }

        fork(updates = {}) {
          const data = { ...this.toObject(), ...updates };
          return new Entity(data);
        }

        branch(updates = {}) {
          validate(updates);
          const obj = Object.create(this);
          const keys = Object.keys(updates);
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            Reflect.defineProperty(obj, key, {
              value: updates[key],
              writable: isMutable,
              configurable: false,
              enumerable: true,
            });
          }
          return isMutable ? Object.seal(obj) : Object.freeze(obj);
        }

        toObject() {
          const obj = {};
          for (let i = 0; i < fields.length; i++) {
            const key = fields[i];
            obj[key] = this[key];
          }
          return obj;
        }
      },
    };

    return Entity;
  }
}

// browser.js

const UINT32_MAX = 0xffffffff;
const BUF_LEN = 1024;
const BUF_SIZE = BUF_LEN * Uint32Array.BYTES_PER_ELEMENT;

const randomBuffer = crypto.getRandomValues(new Uint8Array(BUF_SIZE));

const randomPrefetcher = {
  buf: randomBuffer,
  view: new DataView(
    randomBuffer.buffer,
    randomBuffer.byteOffset,
    randomBuffer.byteLength,
  ),
  pos: 0,
  next() {
    const { buf, view, pos } = this;
    let start = pos;
    if (start === buf.length) {
      start = 0;
      crypto.getRandomValues(buf);
    }
    const rnd = view.getUint32(start, true) / (UINT32_MAX + 1);
    this.pos = start + Uint32Array.BYTES_PER_ELEMENT;
    return rnd;
  },
};

const toRange = (rnd, min, max) => {
  if (min === undefined) return rnd;
  const hasMax = max !== undefined;
  const a = hasMax ? min : 0;
  const b = hasMax ? max : min;
  return a + Math.floor(rnd * (b - a + 1));
};

const cryptoRandom = (min, max) => {
  const rnd = randomPrefetcher.next();
  return toRange(rnd, min, max);
};

const random = (min, max) => {
  const rnd = Math.random();
  return toRange(rnd, min, max);
};

const generateUUID = () => crypto.randomUUID();

const latin1Decoder = new TextDecoder('latin1');

const generateKey = (possible, length) => {
  if (length < 0) return '';
  const base = possible.length;
  if (base < 1) return '';
  const key = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const index = cryptoRandom(0, base - 1);
    key[i] = possible.charCodeAt(index);
  }
  return latin1Decoder.decode(key);
};

export {
  Error,
  DomainError,
  isError,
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
  bytesToHex,
  hexToBytes,
  bytesToBase64url,
  base64urlToBytes,
  concatBytes,
  toBytes,
  sample,
  shuffle,
  projection,
  partitionPoint,
  chunksOf,
  trimOldest,
  remember,
  isIntegerInRange,
  toBool,
  timeout,
  delay,
  timeoutify,
  until,
  untilAborted,
  anySignal,
  throttle,
  debounce,
  duration,
  nowDate,
  nowDateTimeUTC,
  parseMonth,
  parseDay,
  parseEvery,
  nextEvent,
  makePrivate,
  protect,
  jsonParse,
  isHashObject,
  isPlainObject,
  hasExactKeys,
  deepFreeze,
  flatObject,
  unflatObject,
  getSignature,
  namespaceByPath,
  serializeArguments,
  firstKey,
  isInstanceOf,
  Collector,
  collect,
  CircularBuffer,
  Emitter,
  parseHost,
  parseParams,
  parseCookies,
  parseRange,
  resolveRange,
  ipToBytes,
  bytesToIp,
  isLoopback,
  ipNetwork,
  Pool,
  Lease,
  Result,
  Semaphore,
  KeyedSemaphore,
  TokenBucket,
  bytesToSize,
  sizeToBytes,
  Deque,
  Queue,
  Stack,
  List,
  ListNode,
  ConsList,
  cons,
  uncons,
  Trie,
  UnrolledList,
  Struct,
  cryptoRandom,
  random,
  generateUUID,
  generateKey,
};
