'use strict';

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

module.exports = { writeObjectKey, readOwn };
