'use strict';

const { isConstant, isFirstLetter, toUpperCamel } = require('./strings.js');
const { split } = require('./strings.js');
const { writeObjectKey, readOwn } = require('./keys.js');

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

module.exports = {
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
};
