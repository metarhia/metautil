'use strict';

const { isConstant, isFirstLetter, toUpperCamel } = require('./strings.js');
const { between, split } = require('./strings.js');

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

const OBJECT_SPECIAL_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const writeObjectKey = (target, key, value) => {
  if (!OBJECT_SPECIAL_KEYS.has(key)) {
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
  let value = undefined;
  if (!Object.hasOwn(target, key)) return value;
  if (OBJECT_SPECIAL_KEYS.has(key)) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    value = descriptor.value;
  } else {
    value = target[key];
  }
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
      const section = readOwn(result, prefix);
      if (section !== undefined) {
        writeObjectKey(section, newKey, value);
      } else {
        const created = {};
        writeObjectKey(created, newKey, value);
        writeObjectKey(result, prefix, created);
      }
      continue;
    }
    writeObjectKey(result, key, value);
  }
  return result;
};

const getSignature = (method) => {
  const src = method.toString();
  const signature = between(src, '({', '})');
  if (signature === '') return [];
  return signature.split(',').map((s) => s.trim());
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
    data[par] = args[par];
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
  flatObject,
  unflatObject,
  getSignature,
  namespaceByPath,
  serializeArguments,
  firstKey,
  isInstanceOf,
};
