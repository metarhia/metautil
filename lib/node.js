'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const fsp = fs.promises;
const { toBool } = require('./async.js');

const UINT32_MAX = 0xffffffff;
const BUF_LEN = 1024;
const BUF_SIZE = BUF_LEN * Uint32Array.BYTES_PER_ELEMENT;

const randomBuffer = crypto.randomBytes(BUF_SIZE);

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
      crypto.randomFillSync(buf);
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

const generateUUID = crypto.randomUUID;

const generateKey = (possible, length) => {
  if (length < 0) return '';
  const base = possible.length;
  if (base < 1) return '';
  const key = Buffer.allocUnsafe(length);
  for (let i = 0; i < length; i++) {
    const index = crypto.randomInt(0, base);
    key[i] = possible.charCodeAt(index);
  }
  return key.toString('latin1');
};

const CRC_LEN = 4;

const crcToken = (secret, key) => {
  const md5 = crypto.createHash('md5').update(`${key}${secret}`);
  return md5.digest('hex').substring(0, CRC_LEN);
};

const generateToken = (secret, characters, length) => {
  if (length < CRC_LEN || secret === '' || characters === '') return '';
  const key = generateKey(characters, length - CRC_LEN);
  return key + crcToken(secret, key);
};

const validateToken = (secret, token) => {
  if (typeof token !== 'string' || token.length < CRC_LEN) return false;
  const crc = token.slice(-CRC_LEN);
  const key = token.slice(0, -CRC_LEN);
  const expected = crcToken(secret, key);
  const secretSign = Buffer.from(expected);
  const tokenSign = Buffer.from(crc);
  if (secretSign.length !== tokenSign.length) return false;
  return crypto.timingSafeEqual(secretSign, tokenSign);
};

const SCRYPT_NAMES = ['N', 'r', 'p', 'maxmem'];
const SCRYPT_PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SCRYPT_OPTIONS = SCRYPT_NAMES.map(
  (name) => `${name}=${String(SCRYPT_PARAMS[name])}`,
);
const SCRYPT_PREFIX = `$scrypt$${SCRYPT_OPTIONS.join(',')}$`;

const serializeHash = (hash, salt) => {
  const saltString = salt.toString('base64').split('=')[0];
  const hashString = hash.toString('base64').split('=')[0];
  return `${SCRYPT_PREFIX}${saltString}$${hashString}`;
};

const SCRYPT_MAX = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SCRYPT_MIN = { N: 2, r: 1, p: 1, maxmem: 1 };
const MAX_SALT_LEN = 64;
const MAX_HASH_LEN = 64;

const isPowerOfTwo = (value) => value > 0 && (value & (value - 1)) === 0;

const parseOptions = (options) => {
  const params = {};
  if (options === '') throw new Error('Invalid scrypt parameters');
  const items = options.split(',');
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const eq = item.indexOf('=');
    if (eq <= 0) throw new Error('Invalid scrypt parameters');
    const name = item.slice(0, eq);
    const raw = item.slice(eq + 1);
    if (!SCRYPT_NAMES.includes(name)) {
      throw new Error('Invalid scrypt parameters');
    }
    if (raw.length === 0 || !/^\d+$/.test(raw)) {
      throw new Error('Invalid scrypt parameters');
    }
    params[name] = Number(raw);
  }
  for (let i = 0; i < SCRYPT_NAMES.length; i++) {
    const name = SCRYPT_NAMES[i];
    const value = params[name];
    if (!Number.isSafeInteger(value)) {
      throw new Error('Invalid scrypt parameters');
    }
    if (value < SCRYPT_MIN[name] || value > SCRYPT_MAX[name]) {
      throw new Error('Invalid scrypt parameters');
    }
  }
  if (!isPowerOfTwo(params.N)) throw new Error('Invalid scrypt parameters');
  return params;
};

const HASH_PARTS = 5;

const deserializeHash = (phcString) => {
  const parts = phcString.split('$');
  if (parts.length !== HASH_PARTS) {
    throw new Error('Invalid format; Expected $name$options$salt$hash');
  }
  const name = parts[1];
  const options = parts[2];
  const salt64 = parts[3];
  const hash64 = parts[4];
  if (name !== 'scrypt') {
    throw new Error('Node.js crypto module only supports scrypt');
  }
  const params = parseOptions(options);
  const salt = Buffer.from(salt64, 'base64');
  const hash = Buffer.from(hash64, 'base64');
  if (salt.length === 0 || salt.length > MAX_SALT_LEN) {
    throw new Error('Invalid scrypt parameters');
  }
  if (hash.length === 0 || hash.length > MAX_HASH_LEN) {
    throw new Error('Invalid scrypt parameters');
  }
  return { params, salt, hash };
};

const SALT_LEN = 32;
const KEY_LEN = 64;

const hashPassword = (password) =>
  new Promise((resolve, reject) => {
    crypto.randomBytes(SALT_LEN, (saltError, salt) => {
      if (saltError !== null) return void reject(saltError);
      crypto.scrypt(password, salt, KEY_LEN, SCRYPT_PARAMS, (error, hash) => {
        if (error !== null) return void reject(error);
        const serialized = serializeHash(hash, salt);
        resolve(serialized);
      });
    });
  });

const validatePassword = (password, serHash) => {
  const { params, salt, hash } = deserializeHash(serHash);
  return new Promise((resolve, reject) => {
    const callback = (error, hashedPassword) => {
      if (error !== null) return void reject(error);
      const valid = crypto.timingSafeEqual(hashedPassword, hash);
      resolve(valid);
    };
    crypto.scrypt(password, salt, hash.length, params, callback);
  });
};

const md5 = (filePath) => {
  const hash = crypto.createHash('md5');
  const file = fs.createReadStream(filePath);
  return new Promise((resolve, reject) => {
    file.on('error', reject);
    hash.once('readable', () => {
      const digest = hash.read().toString('hex');
      resolve(digest);
    });
    file.pipe(hash);
  });
};

const DNS_PREFIX = 'DNS:';

const getX509names = (cert) => {
  const { subject, subjectAltName } = cert;
  const subjectName = subject.split('=').pop();
  if (typeof subjectAltName !== 'string' || subjectAltName === '') {
    return [subjectName];
  }
  const parts = subjectAltName.split(', ');
  const altNames = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.startsWith(DNS_PREFIX)) {
      altNames.push(entry.substring(DNS_PREFIX.length));
    }
  }
  return [subjectName, ...altNames];
};

const MISSING_STAT = new Set(['ENOENT', 'ENOTDIR']);

const statOrNull = (filePath) =>
  fsp.stat(filePath).catch((error) => {
    if (MISSING_STAT.has(error.code)) return null;
    throw error;
  });

const exists = async (filePath) => {
  const stats = await statOrNull(filePath);
  return stats !== null;
};

const fileExists = async (filePath) => {
  const stats = await statOrNull(filePath);
  return stats !== null && !stats.isDirectory();
};

const directoryExists = async (filePath) => {
  const stats = await statOrNull(filePath);
  return stats !== null && stats.isDirectory();
};

const ensureDirectory = async (dirPath) => {
  const alreadyExists = await directoryExists(dirPath);
  if (alreadyExists) return true;
  return fsp.mkdir(dirPath).then(...toBool);
};

const parsePath = (relPath) => {
  const name = path.basename(relPath, '.js');
  const names = relPath.split(path.sep);
  names[names.length - 1] = name;
  return names;
};

module.exports = {
  cryptoRandom,
  random,
  generateUUID,
  generateKey,
  crcToken,
  generateToken,
  validateToken,
  serializeHash,
  deserializeHash,
  hashPassword,
  validatePassword,
  md5,
  getX509names,
  exists,
  directoryExists,
  fileExists,
  ensureDirectory,
  parsePath,
};
