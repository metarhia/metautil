'use strict';

// Keep handles visible so tests can check cleanup and replay a stale callback.
const trackTimers = (t) => {
  const timers = new Set();
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    const handle = {
      delay,
      fire() {
        timers.delete(handle);
        callback();
      },
    };
    timers.add(handle);
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', (handle) => {
    timers.delete(handle);
  });
  return timers;
};

module.exports = { trackTimers };
