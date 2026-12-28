'use strict';

const { isNativeError } = require('node:util').types;
const { toLogLine } = require('./strings.js');

const MAX_LINE = 1000;
const MAX_FRAMES = 50;
const MAX_CAUSES = 4;
const FRAME = /^ {4}at .*$/gm;
const UNREADABLE = 'Error without a readable text';

const toLine = (text) => toLogLine(text, MAX_LINE);

// By type, not by fields: data of a client can have any of them. An error of
// another realm is not an instance of the class here
const isErrorObject = (value) => value instanceof Error || isNativeError(value);

// Messages can hold text of a client. Only what looks like a frame, behind
// the message, is on lines of its own. A message that was changed later may be
// missing in the stack, which then stays one line
const stackToLog = (error) => {
  const { stack } = error;
  if (typeof stack !== 'string' || stack === '') return toLine(String(error));
  const message = String(error.message);
  const start = stack.indexOf(message);
  if (start === -1) return toLine(stack);
  const lineEnd = stack.indexOf('\n', start + message.length);
  const end = lineEnd === -1 ? stack.length : lineEnd;
  let text = toLine(stack.slice(0, end));
  let count = 0;
  for (const match of stack.slice(end).matchAll(FRAME)) {
    text += `\n${toLine(match[0])}`;
    if (++count === MAX_FRAMES) break;
  }
  return text;
};

const valueToLog = (value) => {
  const message = value?.message;
  const isText = typeof message === 'string' && message !== '';
  return toLine(isText ? message : String(value));
};

// Called where an error is handled, so it never throws one
const errorToLog = (value) => {
  let error = value;
  let text = '';
  let separator = '';
  try {
    for (let i = 0; i <= MAX_CAUSES; i++) {
      if (!isErrorObject(error)) return text + separator + valueToLog(error);
      text += separator + stackToLog(error);
      separator = '\nCause: ';
      error = error.cause;
      if (error === undefined) break;
    }
    return text;
  } catch {
    return text + separator + UNREADABLE;
  }
};

module.exports = { errorToLog };
