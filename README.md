# Metarhia utilities

[![ci status](https://github.com/metarhia/metautil/workflows/Testing%20CI/badge.svg)](https://github.com/metarhia/metautil/actions?query=workflow%3A%22Testing+CI%22+branch%3Amaster)
[![snyk](https://snyk.io/test/github/metarhia/metautil/badge.svg)](https://snyk.io/test/github/metarhia/metautil)
[![npm version](https://badge.fury.io/js/metautil.svg)](https://badge.fury.io/js/metautil)
[![npm downloads/month](https://img.shields.io/npm/dm/metautil.svg)](https://www.npmjs.com/package/metautil)
[![npm downloads](https://img.shields.io/npm/dt/metautil.svg)](https://www.npmjs.com/package/metautil)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/metarhia/metautil/blob/master/LICENSE)

## Usage

- Install: `npm install metautil`
- CommonJS `const metautil = require('metautil')`
- Node.js ESM `import { collect, List, Pool } from 'metautil'`
- Browser ESM `import { collect, List, Pool } from './metautil.mjs'`

## Behavior notes

- `timeoutify` races the input against a timer. Settling the wrapper does not
  cancel or stop the original promise.
- `untilAborted` races the input against the signal. An abort does not cancel
  or stop the original promise, so pass the signal to the operation as well
  when it accepts one. A rejection that arrives after the abort is ignored.
- `anySignal` uses `AbortSignal.any` when the runtime has it. Without it (for
  example Node.js 18.0–18.16) the combined signal listens to every source
  until one of them aborts, so a long-lived source keeps each combined signal
  made from it alive until then.
- `until` checks the deadline and the signal between probes and never runs
  two probes at once. A pending async probe is not interrupted: the wrapper
  settles when that probe does, and an abort then wins over its value.
  The deadline uses the monotonic `performance.now()`.
- `Emitter.toAsyncIterable` keeps an unbounded FIFO of events until the
  iterator is closed. Break out of `for await` or call `return()` so the
  event and `error` listeners are removed. A slow consumer retains every
  unread value.
- `Struct.branch` shares the parent through the prototype. Unspecified fields
  stay inherited, `instanceof` still holds, and a deep chain keeps every
  parent alive. `fork` copies into a flat record. A sealed branch cannot
  assign an inherited field that `branch` did not set.
- `validateToken` checks a 4-character MD5 prefix (16 bits). It is not a
  message authentication code. Tokens shorter than that checksum are `false`.
- `Semaphore.leave()` throws `Semaphore over-release` when no permit is held
  and nobody is waiting. `timeout: 0` waits indefinitely.
- `trimOldest` and `remember` make one pass over the entries. When `onEvict`
  puts entries back, the collection can stay above its capacity.
- `collect` with duplicate key names throws `TypeError`. An own `undefined`
  value counts as present.
- `ipToInt` returns `NaN` unless the string is exactly four decimal octets in
  `0..255` with no leading zeros.
- `bytesToIp` writes an IPv6 address as Node.js reports it for a socket,
  except the deprecated IPv4-compatible range `::/96` from `::1:0` up: it is
  `::1:2` here and `::0.1.0.2` in Node.js. `ipToBytes` reads both.
- `isLoopback` is for a parsed host name (`url.hostname`) or a socket
  address. A value with a port, a path, a trailing dot or spaces is `false`.
- `Result.fail(null)` and `Result.fail(undefined)` are failures.
- `hexToBytes` and `base64urlToBytes` return `null` for anything but the
  canonical text of a byte sequence. They never throw and never guess.
- `toBytes` returns a view, not a copy: writes through the result change the
  source data. `concatBytes` always copies.
- `resolveRange` returns `null` both for a range that selects no bytes and
  for `{}`, which `parseRange` returns for a missing, malformed or
  unsupported header. Check for `{}` first to tell a whole response from
  `416`.
- `deepFreeze` freezes in place, so every holder of the object sees it
  frozen. Copy first, for example with `structuredClone`, to keep a mutable
  original. Only plain objects and arrays are frozen: a class instance, a
  `Map`, a `Set`, a `Date` or a typed array inside stays mutable.

## Async utilities

Use integer milliseconds from 0 to 2147483647 for `timeout`, `delay`,
`timeoutify`, `until` (both `msec` and `interval`), `Semaphore`, `Pool` and
`Collector`. Invalid durations cause a `TypeError` (a rejection for promise
helpers). Zero schedules a timer in `timeout`, `delay` and `timeoutify`,
makes `until` probe exactly once and disables the deadline in the three
classes.

- `toBool = [() => true, () => false]`
  - Example: `const created = await mkdir(path).then(...toBool);`
- `timeout(msec: number, signal?: AbortSignal): Promise<void>`
- `delay(msec: number, signal?: AbortSignal): Promise<void>`
  — both `delay` and `timeout` reject with `signal.reason` on cancellation
- `timeoutify<T>(promise: PromiseLike<T>, msec: number): Promise<T>`
  — does not cancel `promise` when the timer wins
- `until<T>(probe: () => T | PromiseLike<T>, msec: number, options?: UntilOptions): Promise<T>`
  - Calls `probe` at once and then every `interval` ms until it returns or
    resolves to a truthy value; fulfills with that value
  - Rejects with the error of `timeout(msec)` when the last probe, made at
    the deadline, is still falsy; rejects at once with what `probe` throws
  - `UntilOptions`: `{ interval?: number, signal?: AbortSignal }`, `interval`
    defaults to `10`; an aborted `signal` rejects with `signal.reason`, also
    when `probe` fails because of the same abort
- `untilAborted<T>(task: T | PromiseLike<T>, signal?: AbortSignal | null): Promise<T>`
  - Settles like `task`, or rejects with `signal.reason` as soon as `signal`
    aborts; at once when it is already aborted
  - Without a signal returns `Promise.resolve(task)`; does not cancel `task`
- `anySignal(...signals: Array<AbortSignal | null | undefined>): AbortSignal | undefined`
  - Skips `null`, `undefined` and repeated signals; returns `undefined` when
    none is left and the signal itself, without a new one, when one is left
  - For two or more returns a signal that aborts with the `reason` of the
    first one to abort; already aborted when one of them is, with the reason
    of the first aborted argument
  - Throws `TypeError` for any other value
  - Keeps its sources alive, so an inline `AbortSignal.timeout(msec)` works
    as a deadline
- `throttle(fn: (...args: Array<unknown>) => unknown, msec: number): LimitControl`
  - At most once per `msec`: leading call, trailing with latest args
- `debounce(fn: Function, msec: number): LimitControl`
  - After `msec` quiet: trailing with latest args
- `LimitControl`: `{ fn, cancel, flush }`
  - `fn(...args)` — rate-limited wrapper
  - `cancel()` — clear timer, drop pending args
  - `flush()` — invoke pending args now (no-op if idle)

```js
const signal = anySignal(options.signal, lease.signal);
const chunk = await untilAborted(reader.read(), signal);
```

```js
const server = await until(() => servers.get(name), 5000);
const row = await until(() => db.find(id), 2000, { interval: 50, signal });
const isIdle = await until(() => queue.size === 0, 1000).then(...toBool);
```

```js
const { fn: onScroll, cancel } = throttle(updatePosition, 100);
window.addEventListener('scroll', onScroll);
window.addEventListener('popstate', cancel);

const { fn: onType, flush } = debounce(search, 300);
input.addEventListener('input', onType);
form.addEventListener('submit', flush);
```

## Class `Collector`

Use `collect(keys, options)` or `new Collector(keys, options)` to combine
named results. Every subscriber awaits the same completion. The collector
takes a snapshot of the requested keys. Each key must be a unique string.
An explicit `undefined` counts as a value.

- `exact` defaults to `true`. Set it to `false` to accept extra fields.
- `reassign` defaults to `false`. Set it to `true` to replace a value while
  other keys are pending.
- `timeout` is the deadline in milliseconds. The default of `0` disables it.
  At the deadline, `defaults` supplies missing values. If the result is still
  incomplete or validation is pending, the collector rejects with `TimeoutError`.
- `validate(data)` runs once when all keys are present, including for an empty
  list. Throw or return a rejected promise to fail validation. The collector
  ignores further writes while validation is running.
- `set(key, value)` supplies a field directly. A callable field named `then`
  would turn the result into a thenable, so the collector rejects it.
- `wait(key, promise)` and `wait(key, fn, ...args)` accept promise-like results.
- `take(key, fn, ...args)` supplies an error-first callback to `fn`.
- `collect(sources)` subscribes to a record of promises or collectors.
- `then(onFulfilled?, onRejected?)` returns a promise.
- `fail(reason)` rejects with the original reason, including `null` or
  `undefined`. `abort(reason?)` defaults to an `AbortError`.
- `signal` aborts on any failure. Pass it to cancellable operations.
  `signal.reason` carries the failure, with the standard `AbortError` fallback
  for an undefined reason.
- `keys`, `count`, `data` and `done` expose progress. Use `set` to supply data.

In TypeScript, use `collect<{ id: number; name: string }>(['id', 'name'])`
to check field values and infer the result of `await`.

Collect keys with `.set` method:

```js
const ac = collect(['userName', 'fileName']);

setTimeout(() => ac.set('fileName', 'marcus.txt'), 100);
setTimeout(() => ac.set('userName', 'Marcus'), 200);

const result = await ac;
console.log(result);
```

Collect keys with `.wait` method from async or promise-returning function:

```js
const ac = collect(['user', 'file']);

ac.wait('file', getFilePromisified, 'marcus.txt');
ac.wait('user', getUserPromisified, 'Marcus');

try {
  const result = await ac;
  console.log(result);
} catch (error) {
  console.error(error);
}
```

Collect keys with `.take` method from callback-last-error-first function:

```js
const ac = collect(['user', 'file'], { timeout: 2000, exact: false });

ac.take('file', getFileCallback, 'marcus.txt');
ac.take('user', getUserCallback, 'Marcus');

const result = await ac;
```

Set default values ​​for unset keys using the `options.defaults` argument:

```js
const defaults = { key1: 'sub1', key2: 'sub1' };

const dc = collect(['key1', 'key2'], { defaults, timeout: 2000 });
dc.set('key2', 'sub2');

const result = await dc;
```

Compose collectors (collect subkeys from multiple sources):

```js
const dc = collect(['key1', 'key2', 'key3']);
const key1 = collect(['sub1']);
const key3 = collect(['sub3']);
dc.collect({ key1, key3 });
key1.set('sub1', 11);
dc.set('key2', 2);
key3.set('sub3', 31);
const result = await dc;
```

Complex example: compare `Promise.allSettled` + `Promise.race` vs `Collector` in next two examples:

```js
// Collect 4 keys from different contracts with Promise.allSettled + Promise.race

const promise1 = new Promise((resolve, reject) => {
  fs.readFile('README.md', (err, data) => {
    if (err) return void reject(err);
    resolve(data);
  });
});
const promise2 = fs.promises.readFile('README.md');
const url = 'http://worldtimeapi.org/api/timezone/Europe';
const promise3 = fetch(url).then((data) => data.json());
const promise4 = new Promise((resolve) => {
  setTimeout(() => resolve('value4'), 50);
});
const timeout = new Promise((resolve, reject) => {
  setTimeout(() => reject(new Error('Timed out')), 1000);
});
const data = Promise.allSettled([promise1, promise2, promise3, promise4]);
try {
  const keys = await Promise.race([data, timeout]);
  const [key1, key2, key3, key4] = keys.map(({ value }) => value);
  const result = { key1, key2, key3, key4 };
  console.log(result);
} catch (err) {
  console.log(err);
}
```

Compare with:

```js
// Collect 4 keys from different contracts with Collector

const dc = collect(['key1', 'key2', 'key3', 'key4'], { timeout: 1000 });

dc.take('key1', fs.readFile, 'README.md');
dc.wait('key2', fs.promises.readFile, 'README.md');
const url = 'http://worldtimeapi.org/api/timezone/Europe';
dc.wait(
  'key3',
  fetch(url).then((data) => data.json()),
);
setTimeout(() => dc.set('key4', 'value4'), 50);

try {
  const result = await dc;
  console.log(result);
} catch (err) {
  console.log(err);
}
```

## Bytes utilities

The codecs are strict and canonical: a byte sequence has exactly one text.
Decoders return `null` for malformed input instead of throwing.

- `bytesToHex(bytes: Uint8Array): string` — lowercase, two digits per byte
- `hexToBytes(hex: string): Uint8Array | null` — `null` unless `hex` is a
  string of even length made of `0-9a-f` only (uppercase is refused)
- `bytesToBase64url(bytes: Uint8Array): string` — RFC 4648 §5 alphabet, no
  padding
- `base64urlToBytes(text: string): Uint8Array | null` — `null` unless `text`
  is a string of `A-Za-z0-9_-` only (no `=`, `+`, `/` or whitespace), its
  length is not `4n + 1` and the unused bits of the last character are zero
- `concatBytes(...parts: Uint8Array[]): Uint8Array` — always a new array,
  empty for no parts; throws `TypeError` unless every part is a `Uint8Array`
- `toBytes(data: unknown): Uint8Array | null` — a `Uint8Array` as is, a
  zero-copy view of any other typed array, `DataView`, `ArrayBuffer` or
  `SharedArrayBuffer`, `null` for anything else (string, `Blob`, plain array)

Encoders and `concatBytes` throw `TypeError` unless the argument is a
`Uint8Array` (a `Buffer` or an array from another realm qualifies), so an
`ArrayBuffer`, a `Uint16Array` or a plain array is never read as wrong bytes.

```js
const bytes = hexToBytes('00ff10'); // Uint8Array [0, 255, 16]
bytesToHex(bytes); // '00ff10'
hexToBytes('00FF10'); // null
hexToBytes('0'); // null

const text = bytesToBase64url(Uint8Array.of(251, 255)); // '-_8'
base64urlToBytes(text); // Uint8Array [251, 255]
base64urlToBytes('-_8='); // null: padding
base64urlToBytes('-_9'); // null: the same bytes as '-_8'

const head = Uint8Array.of(1, 2);
concatBytes(head, Uint8Array.of(3)); // Uint8Array [1, 2, 3]
concatBytes(head) === head; // false: a copy

const digest = await crypto.subtle.digest('SHA-256', head); // ArrayBuffer
bytesToHex(toBytes(digest)); // 'a12871fe...'
toBytes('text'); // null
```

A decoder reports a failure the same way as `jsonParse`, so the caller picks
the policy: a predicate is `hexToBytes(text) !== null`, and a parser that
throws is a short wrapper.

```js
const parseKey = (text) => {
  const bytes = base64urlToBytes(text);
  if (bytes === null) throw new TypeError('Invalid base64url');
  return bytes;
};
```

The hex and base64url codecs use what the platform has: the `toBase64`,
`fromBase64`, `toHex` and `fromHex` methods of `Uint8Array`, or `Buffer` in
Node.js. Without them the same results come from JavaScript, in older browsers
for example. The choice is made once, when the module is loaded.

`toBytes` never copies: the result shares memory with `data`. It never throws
and returns `null` for a detached buffer. Like the other functions it reads
the internal type of a value, not `instanceof`, so data created in a `vm`
context or another frame is accepted and an object that fakes
`Symbol.toStringTag` or borrows a prototype is not.

## Crypto utilities

- `cryptoRandom(min?: number, max?: number): number`
- `random(min?: number, max?: number): number`
- `generateUUID(): string`
- `generateKey(possible: string, length: number): string`
- `crcToken(secret: string, key: string): string`
- `generateToken(secret: string, characters: string, length: number): string`
- `validateToken(secret: string, token: string): boolean` — legacy 16-bit
  checksum, not a MAC
- `serializeHash(hash: Buffer, salt: Buffer): string`
- `deserializeHash(phcString: string): HashInfo`
- `hashPassword(password: string): Promise<string>`
- `validatePassword(password: string, serHash: string): Promise<boolean>`
- `md5(fileName: string): Promise<string>`
- `getX509names(cert: X509Certificate): Strings`

```js
const x509 = new crypto.X509Certificate(cert);
const domains = getX509names(x509);
```

## Datetime utilities

- `duration(s: string | number): number`
- `nowDate(date?: Date): string`
- `nowDateTimeUTC(date?: Date, timeSep?: string): string`
- `parseMonth(s: string): number`
- `parseDay(s: string): number`
- `parseEvery(s?: string): Every` — a year has four digits. Use a unit for
  intervals (`120m`, `365d`) and an ordinal for the day (`July 1st`).
  The first three letters identify an English month or weekday
- `isEventDay(every: Every, date?: Date): boolean` — the year, month, day and
  weekday of `every` match the UTC day of `date`. The time does not matter
- `nextEvent(every: Every, date?: Date): number` — milliseconds from `date` to
  the event on the same UTC day, `-1` when it has passed. `0` is both "now"
  and "on another day": `isEventDay` with the same `date` tells them apart.
  A clock time is due at the start of the specified minute and remains due
  throughout that minute. An interval alone counts from `date`.
  Minutes without an hour, as in `:05`, come every hour, so at 23:30 the event
  is at 00:05 of the next day, or `-1` when `every` does not match that day

## Error utilities

- Class `Error`
  - `constructor(message: string, options?: number | string | ErrorOptions)`
    - `options.code?: number | string`
    - `options.cause?: Error`
    - `options.name?: string`
  - `message: string`
  - `stack: string`
  - `code?: number | string`
  - `cause?: Error`
  - `name: string`
- Class `DomainError`
  - `constructor(code?: string, options?: number | string | ErrorOptions)`
    - `options.code?: number | string`
    - `options.cause?: Error`
    - `options.name?: string`
  - `message: string`
  - `stack: string`
  - `code?: number | string`
  - `cause?: Error`
  - `name: string`
  - `toError(errors: Errors): Error`
- `isError(instance: object): boolean`

## Class `Result`

A container holding either a value or an error, useful to avoid `try`/`catch`
boilerplate and to pass either outcome around as a single value.

- `constructor(value?: unknown, error?: unknown)`
- `static ok(value?: unknown): Result`
- `static fail(error: unknown): Result`
- `static from(fn: () => unknown): Result`
- `static fromAsync(fn: () => Promise<unknown>): Promise<Result>`
- `value: unknown`
- `error: unknown`
- `ok: boolean`
- `match(handlers: { ok, fail })`
- `[Symbol.toPrimitive](hint: 'number' | 'string' | 'default'): boolean` —
  `+result` is `1` or `0`, `` `${result}` `` is `'true'` or `'false'`; note
  that `if (result)` is always true (objects are truthy), use `result.ok`
- `unwrap(defaultValue?: unknown): unknown`
- `map(fn: (value: unknown) => unknown): Result`

```js
const parsed = Result.from(() => JSON.parse(input));
if (parsed.ok) console.log(parsed.value);
else console.error(parsed.error);

parsed.match({
  ok: (value) => console.log(value),
  fail: (error) => console.error(error),
});

const loaded = await Result.fromAsync(() => readFile(path));
const size = loaded.map((buffer) => buffer.length).unwrap(0);
```

## File system utilities

- `exists(path: string): Promise<boolean>`
- `directoryExists(path: string): Promise<boolean>`
- `fileExists(path: string): Promise<boolean>`
- `ensureDirectory(path: string): Promise<boolean>`
- `parsePath(relPath: string): Strings`

## HTTP utilities

- `parseHost(host?: string): string` — host name without port; IPv6
  `[addr]:port` → `addr`
- `parseParams(params: string): Cookies`
- `parseCookies(cookie: string): Headers`
- `parseRange(range: string): StreamRange` — reads a single range of the
  `bytes` unit: `bytes=0-99`, `bytes=900-` or `bytes=-100`. The result is `{}`
  for anything else: no header, another unit, several ranges or a bound that
  is not decimal. Send the whole resource then
- `resolveRange(range: StreamRange, size: number): ResolvedRange | null` —
  applies a parsed range to a resource of `size` bytes and returns the
  inclusive `{ start, end }` positions of the selected bytes, clamped to the
  last byte, so the length is `end - start + 1`. `{ tail }` selects the last
  `tail` bytes. The result is `null` when no byte is selected: `start` is at
  or after `size`, `end` is before `start`, `tail` is `0`, `size` is `0`,
  the range is `{}`, or a bound is not a non-negative integer. `end` and
  `tail` can be any large number or `Infinity`: they are clamped to `size`.

  ```js
  const range = metautil.parseRange(req.headers.range);
  const part = metautil.resolveRange(range, size);
  // 'bytes=0-99' of 1000 bytes: { start: 0, end: 99 }
  // 'bytes=900-' of 1000 bytes: { start: 900, end: 999 }
  // 'bytes=-100' of 1000 bytes: { start: 900, end: 999 }
  // 'bytes=1000-' of 1000 bytes: null
  ```

## Log utilities

They make text that a client can write safe for a log: it can not start a line
of its own, hide a part of a line or fill the log.

- `toLogLine(text: string, limit?: number): string` — `text` on one line.
  Control and format characters, line and paragraph separators are written as
  `\u{a}`. A text longer than `limit` characters, `200` by default, is cut
  and ends with `...`. The limit counts characters before they are escaped
- `errorToLog(value: unknown): string` — a thrown value with its causes, in
  Node.js only. The message is on one line, followed by a line for each of the
  first `50` frames of the stack. Up to `4` causes come next, each from a new
  line after `Cause: `. Every line is made by `toLogLine` with the limit
  `1000`. A value that is not an error by its type, such as data with a
  `message` field, takes one line and shows only the message. It never throws

```js
console.log(`${ip}\t${toLogLine(req.method)}\t${toLogLine(req.url, 1000)}`);

toLogLine('x\n10.0.0.1\tCALL'); // 'x\\u{a}10.0.0.1\\u{9}CALL'

try {
  await method(args);
} catch (error) {
  console.error(errorToLog(error));
}
```

## Network utilities

- Deprecated in 4.x: `fetch(url: string, options?: FetchOptions): Promise<Response>`
- `receiveBody(stream: IncomingMessage, limit?: number): Promise<Buffer>` —
  reads the request body; default `limit` is 10MB
- `ipToInt(ip?: string): number` — canonical IPv4, otherwise `NaN`
- `intToIp(int: number): string`
- `ipToBytes(ip: unknown): Uint8Array | null` — 4 bytes of an IPv4 address or
  16 bytes of an IPv6 address, `null` for anything else. IPv4 is read as in
  `ipToInt`. IPv6 is read as `net.isIPv6` reads it: groups of 1 to 4 hex
  digits in any case, one `::` for at least one group, a dotted IPv4 tail. A
  zone id is not a part of the address: strip `%eth0`, brackets, a prefix
  length and a port before the call
- `bytesToIp(bytes: Uint8Array): string` — dotted decimal for 4 bytes,
  RFC 5952 text for 16 bytes: lower case, no leading zeros, the leftmost
  longest run of two or more zero groups as `::`, a dotted tail for an
  IPv4-mapped address. Throws `TypeError` for any other argument
- `isLoopback(host: unknown): boolean` — `true` for the name `localhost` and
  names under `.localhost` in any case, IPv4 `127.0.0.0/8`, IPv6 `::1` and
  an IPv4-mapped loopback (`::ffff:127.0.0.1`) in any spelling. An IPv6
  address may be in brackets or have a zone id: `[::1]`, `::1%lo`. Anything
  else is `false`, also `localhost.` with a trailing dot, `127.1`, `0.0.0.0`
  and `::`. It is a syntactic check of the given text and resolves nothing
- `ipNetwork(ip: string): string` — the key to count a client by in rate and
  connection limits. An IPv4 address is the key itself. An IPv4-mapped IPv6
  address gives its IPv4 address, so a dual-stack listener and an IPv4
  listener agree. Any other IPv6 address gives its `/64` network in RFC 5952
  text, because one host usually owns a whole `/64`. A zone id is dropped,
  whatever characters the interface name has except white space, `%`, `/` and
  brackets. A value that is not an IP address, a non-string too, is returned
  unchanged, so the name of a Unix socket or a placeholder stays a usable key
- `httpApiCall(url: string, options: ApiOptions): Promise<object>`
  - `options.method?: HttpMethod`
  - `options.headers?: object`
  - `options.body?: Body`

`ipToBytes`, `bytesToIp`, `isLoopback` and `ipNetwork` have no dependencies
on Node.js and are a part of the browser module. `ipToBytes` and `bytesToIp`
together give one text for every spelling of an address:

```js
const canonical = (ip) => bytesToIp(ipToBytes(ip)); // throws if not an IP
canonical('2001:0DB8:0:0:0:0:0:1'); // '2001:db8::1'
canonical('0:0:0:0:0:FFFF:C000:201'); // '::ffff:192.0.2.1'

// IPv4 client of a dual-stack socket
const bytes = ipToBytes('::ffff:192.0.2.1');
bytesToIp(bytes.subarray(12)); // '192.0.2.1'

ipNetwork('192.0.2.1'); // '192.0.2.1'
ipNetwork('::FFFF:C000:201'); // '192.0.2.1'
ipNetwork('2001:DB8:1:2:a:b:c:d'); // '2001:db8:1:2::/64'
ipNetwork('2001:db8:1:2::1'); // '2001:db8:1:2::/64'
ipNetwork('fe80::1%eth0'); // 'fe80::/64'
ipNetwork('/run/app.sock'); // '/run/app.sock'
```

## Number utilities

- `isIntegerInRange(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): boolean`
  is `true` only when `value` is a safe integer and `min <= value <= max`,
  both bounds inclusive. It is `false` for `NaN`, `Infinity`, fractions,
  numeric strings, `BigInt`, `Number` objects and integers outside the safe
  range, and when a bound is not a number, is `NaN` or `min > max`. It never
  throws. `-0` is treated as `0`. In TypeScript it narrows `value` to
  `number`.

```js
isIntegerInRange(42); // true: a counter, size or timestamp from 0
isIntegerInRange(-1); // false
isIntegerInRange('42'); // false
isIntegerInRange(8000, 1, 65535); // true: a port
isIntegerInRange(-5, -10, 10); // true
isIntegerInRange(5, -Infinity); // true: any safe integer
```

| Check                                | Call                                 |
| ------------------------------------ | ------------------------------------ |
| natural number: `isNatural(v)`       | `isIntegerInRange(v)`                |
| count up to a limit: `isCount(v, n)` | `isIntegerInRange(v, 0, n)`          |
| sequence number from 1: `isSeq(v)`   | `isIntegerInRange(v, 1)`             |
| timer delay: `isTimeout(v)`          | `isIntegerInRange(v, 0, 2147483647)` |
| TCP or UDP port                      | `isIntegerInRange(v, 1, 65535)`      |
| option in `min..max`                 | `isIntegerInRange(v, min, max)`      |

## Objects utilities

- `makePrivate(instance: object): object`
- `protect(allowMixins: Strings, ...namespaces: Namespaces): void`
- `jsonParse(data?: Buffer | string | null): unknown` — safe parse; returns
  `null` on error or nullish input
- `isHashObject(o: string | number | boolean | object): boolean`
- `isPlainObject(value: unknown): value is Record<string, unknown>` — `true`
  for a non-array object whose prototype is `null` or `Object.prototype`,
  also the `Object.prototype` of another realm (`node:vm` context, iframe).
  `isHashObject` accepts any non-array object, so a `Date`, a `Map` and class
  instances pass it and fail `isPlainObject`. Only the prototype is examined.
  A `Proxy` answers through its traps, and an error they throw propagates.
- `hasExactKeys(value: unknown, names: ReadonlyArray<string>): boolean` —
  `true` when `value` passes `isPlainObject` and its own enumerable string
  keys are exactly `names`, in any order. Symbol keys, non-enumerable and
  inherited properties do not count. `names` must hold distinct strings: a
  repeated name is `false` for the exact object and `true` for an object
  with one unknown key per repeat. A missing name is always `false`.
- `deepFreeze<T>(value: T): DeepReadonly<T>` — freezes `value` and every
  plain object and array reachable through them, in place, and returns it.
  Plain is what `isPlainObject` accepts. Cycles and shared references are
  visited once, a deep structure does not overflow the stack, and an object
  that is already frozen is still walked, unless an earlier `deepFreeze` has
  frozen everything in it. The value is data, as from `JSON.parse`: only
  enumerable properties with string keys are read and followed. An object
  under a symbol key or in a non-enumerable property is not frozen, and an
  accessor may be called, so do not pass objects that compute their parts.
  Anything else is left as is and not visited: class instances, `Map`, `Set`,
  `Date`, typed arrays, functions, module namespaces, `process.env` and live
  objects such as timers and signals, which stop working when frozen. The
  exports of a CommonJS module are usually a plain object: do not pass a value
  that holds them. A primitive is returned unchanged.
- `flatObject(source: Dictionary, fields?: Strings): Dictionary`
- `unflatObject(source: Dictionary, fields: Strings): Dictionary`
- `getSignature(method: Function): Strings`
  reads the keys of a flat object pattern in the first parameter of a
  function, arrow or method, including async handlers. For example,
  `({ text: value, lang = 'en' } = {}, context) => value` yields
  `['text', 'lang']`. Use ASCII identifiers and simple defaults such as
  numbers, unescaped quoted strings, names, `[]` and `{}`. Unsupported
  patterns (including nested bindings, rest, computed keys and calls in
  field defaults) return `[]`. Supply explicit metadata for complex handlers.
- `namespaceByPath(namespace: Dictionary, path: string): Dictionary | null`
- `serializeArguments(fields: Strings, args: Dictionary): string`
- `firstKey(obj: Dictionary): string | undefined`
- `isInstanceOf(obj: unknown, constrName: string): boolean`

## Class `Struct`

Typed records with schema inferred from literal defaults.

- `Struct.immutable(className: string, defaults: object): StructClass`
- `Struct.mutable(className: string, defaults: object): StructClass`

Default literals define field types:

- `undefined` → schema `unknown`, accepts any value, defaults to `undefined`
- `null` → schema `ref`, accepts null, objects, and functions, defaults to `null`
- `[]` → schema `array`, accepts arrays, fresh copy per instance
- `{}` → schema `object`, accepts plain objects, fresh copy per instance
- primitive → schema `typeof`, accepts exact primitive type, literal default value

Generated class:

- `constructor(data?: object)`
- `static create(data?: object): StructRecord`
- `static fields: Array<string>`
- `static schema: object`
- `static mutable: boolean`
- `update(updates: object): this` (mutable only)
- `fork(updates?: object): StructRecord`
- `branch(updates?: object): StructRecord` — prototype chain, not a copy
- `toObject(): object`

```js
const City = metautil.Struct.immutable('City', { name: 'Unknown' });
const rome = new City({ name: 'Rome' });

const User = metautil.Struct.mutable('User', {
  id: 0,
  name: 'Anonymous',
  roles: [],
});
const marcus = User.create({ id: 1, name: 'Marcus' });
```

## Class `Lease`

Exclusive handle returned by `Pool.capture()`. Holds a pool resource until
`release()` is called (via the lease or `pool.release(lease)`).

- `constructor(resource: unknown, release: () => void)`
- `resource: unknown` — captured pool item (readonly)
- `release(): void` — return the resource to the pool; throws if already
  released

## Class `Pool`

A round-robin pool of reusable resources. Use `run` for scoped work.
The pool releases the resource when the callback completes, throws or
returns a promise that settles.

```js
const pool = new Pool({ timeout: 1000 });
pool.add(connection);
const rows = await pool.run((db) => db.query('SELECT 1'));
```

- `constructor({ timeout = 0, maxPending } = {})` sets the maximum wait in
  milliseconds. Zero means no deadline. The queue has no practical limit
  by default. Set `maxPending` to cap its length or `0` to reject on contention.
- `add(resource)` adds a unique resource and serves the oldest waiter first.
- `remove(resource)` unregisters a free or leased resource and returns whether
  it existed. An outstanding lease can still be released once, with no effect
  on a replacement, even if you add the same object again. Existing waiters
  keep their place and deadline for the next addition.
- `next()` returns the next free resource without leasing it, or `null`.
- `run(fn, signal?)` returns a promise for the callback result. It rejects
  with `Pool is empty` if the pool has no resources.
- `capture(signal?)` returns a lease immediately, a promise for a lease when
  all resources are busy, or `null` when the pool has no resources.
- `release(lease)` and `lease.release()` return the resource to the pool.
  Release a manually captured lease exactly once, usually in `finally`.
- `isFree(resource)` reports whether a resource is available.
- `pending` counts waiting requests.
- `cancelPending(reason?)` rejects all queued captures. Active leases stay
  valid and the pool accepts new requests.

An optional `AbortSignal` cancels acquisition. Once the resource is leased,
the callback controls cancellation. The lease stays exclusive until the
callback settles.

### Migrating a worker pool from 5.x

Register each worker with `add(worker)` when initialization completes.
Call `remove(worker)` on exit. The application owns startup, replacement,
and shutdown. An empty pool returns `null` from both `next()` and `capture()`.
Gate submissions until startup completes and call `cancelPending(reason)`
if no more replacements will arrive.

`next()` is synchronous. Use it for work that can share a worker. To wait
when every worker is busy, use `run` with the pool's configured timeout.
This fallback holds a lease for the entire call. Select `run` directly for
exclusive work. A previous nonexclusive selection never reserves a worker.

```js
const dispatch = (pool, invoke, exclusive, signal) => {
  signal?.throwIfAborted();
  const worker = exclusive ? null : pool.next();
  return worker === null ? pool.run(invoke, signal) : invoke(worker);
};
```

For manual ownership, `await pool.capture(signal)` handles both immediate
and queued acquisition. Check for `null`, use `lease.resource`, then call
`lease.release()` in `finally`. Replace any `pool.release(worker)` calls.
Calling `.catch()` directly on a synchronous result is invalid.

## Data structures

Most data structure classes share a common interoperability contract:
`static fromArray`, `toArray`, and `[Symbol.iterator]`, making structures
convertible through `Array` as the universal interchange format.
`ConsList` also exposes `static fromIterable`.

`CircularBuffer` is a growable ring with Array-like end operations
(`unshift` / `push` / `shift` / `pop`) and random access through `at`.
`Deque` exposes the same double-ended operations over `CircularBuffer`.
`Queue` (`enqueue` / `dequeue` / `peek`) and `Stack`
(`push` / `pop` / `peek`) are thin ADT facades over `CircularBuffer`.

`List` is a mutable sequence backed by a doubly-linked `ListNode` chain.
`ListNode` is the low-level link cell (`create` / `append` / `prepend` /
`unlink` / `seek` / `fromArray` / `copy` / `link`) for custom structures
that own their own head, tail, and size.

`ConsList` is an immutable cons-list ADT with structural sharing.
`Trie` is a prefix tree for string keys with optional associated values.
`UnrolledList` is a specialized high-throughput FIFO backed by pooled
unrolled nodes. It implements the same FIFO operations as `Queue`.

| Class            | ADT            | Backed by        | Ends | Index |
| ---------------- | -------------- | ---------------- | ---- | ----- |
| `CircularBuffer` | ring buffer    | array            | O(1) | O(1)  |
| `Deque`          | double-ended   | `CircularBuffer` | O(1) | —     |
| `Queue`          | FIFO           | `CircularBuffer` | O(1) | —     |
| `Stack`          | LIFO           | `CircularBuffer` | O(1) | —     |
| `UnrolledList`   | FIFO           | pooled unrolled  | O(1) | —     |
| `List`           | sequence       | `ListNode`       | O(1) | O(n)  |
| `ConsList`       | immutable cons | shared nodes     | O(1) | O(n)  |
| `Trie`           | prefix map     | character nodes  | —    | —     |

```js
// Any interoperable structure can feed any other through Array
const list = List.fromArray([1, 2, 3, 4, 5]);
const queue = Queue.fromArray(list.filter((n) => n % 2 === 0).toArray());
const deque = Deque.fromArray(queue.toArray());
const cons = ConsList.fromArray(deque.toArray());
```

## Class `ConsList`

An immutable singly-linked cons-list with structural sharing.
Every `prepend` returns a new `ConsList` that shares its tail with the
original — enabling multiple independent branches from a common suffix
at zero copy cost (inspired by LISP cons cells).

- `static empty: ConsList<never>` — canonical empty singleton
- `static of<T>(...values: Array<T>): ConsList<T>` — build from arguments
  in order (same as `fromArray(values)`)
- `static fromArray<T>(values: Array<T>): ConsList<T>`
- `static fromIterable<T>(iterable: Iterable<T>): ConsList<T>`
- `static merge<T>(...lists: Array<ConsList<T>>): ConsList<T>` — join in
  argument order (`merge(a, b)` → `a` then `b`); O(n) over all but the
  last list; shares the last list as suffix; no args → `empty`
- `prepend(value: T): ConsList<T>` — O(1), new list with `value` at the
  front, sharing this list as tail
- `uncons(): Uncons<T>` — split head and rest
  (`empty` → `{ value: undefined, tail: empty }`); inverse of `cons`
- `equals(other: ConsList<T>): boolean` — structural equality (`===` on
  elements; non-`ConsList` → `false`; same reference short-circuits)
- `includes(value: T): boolean` — O(n), whether `value` appears
  (SameValueZero like `Array.prototype.includes`, so `NaN` is found)
- `member(value: T): ConsList<T>` — O(n), first suffix whose head `===`
  `value` (shared node), or `empty` if missing; e.g.
  `of(1, 2, 3).member(2)` → `[2, 3]`
- `toReversed(): ConsList<T>` — O(n), new list in reverse order
- `map<U>(fn: (value: T, index: number) => U): ConsList<U>` — O(n), new
  list of mapped values
- `filter(fn: (value: T, index: number) => unknown): ConsList<T>` — O(n),
  keeps elements where `fn` returns a truthy value
- `find(fn: (value: T, index: number) => unknown): T | undefined` — O(n),
  first element where `fn` returns a truthy value
- `some(fn: (value: T, index: number) => unknown): boolean` — O(n), whether
  `fn` returns a truthy value for any element
- `every(fn: (value: T, index: number) => unknown): boolean` — O(n), whether
  `fn` returns a truthy value for every element
- `reduce(fn: (acc: T, value: T, index: number) => T): T` — O(n); throws
  `TypeError` on empty list without a seed
- `reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U` —
  O(n)
- `readonly value: T | undefined` — head (front) element
- `readonly tail: ConsList<T>` — rest after the head (O(1), shared;
  `empty` when none)
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>`
- `readonly size: number`
- `isEmpty(): boolean`

**Interface `Uncons<T>`** — result of `uncons()`:

- `value: T | undefined`
- `tail: ConsList<T>`

```js
const shared = ConsList.of(3, 4, 5);

const branch1 = shared.prepend(2).prepend(1); // [1, 2, 3, 4, 5]
const branch2 = shared.prepend(99); // [99, 3, 4, 5]

// Both branches share the [3, 4, 5] suffix — no copying
console.log(branch1.tail.tail === shared); // true
console.log(branch2.tail === shared); // true
```

```js
const { ConsList, cons } = metautil;

const list = ConsList.of(1, 2, 3);
const { value, tail } = list.uncons();
console.log(value); // 1
console.log(tail.toArray()); // [2, 3]

// Round-trip with cons (inverse of uncons)
console.log(cons(value, tail).toArray()); // [1, 2, 3]

const empty = ConsList.empty.uncons();
console.log(empty.value); // undefined
console.log(empty.tail === ConsList.empty); // true
```

**Use case: undo history with branching (time-travel state)**

```js
let history = ConsList.of('draft v1');
history = history.prepend('draft v2');
history = history.prepend('draft v3');
console.log(history.value); // 'draft v3'

// Jump back in time — earlier states remain valid and untouched
const undone = history.tail;
console.log(undone.value); // 'draft v2'

// Branch a new edit off the older state without affecting `history`
const branched = undone.prepend('draft v2b');
console.log(branched.toArray()); // ['draft v2b', 'draft v2', 'draft v1']
console.log(history.toArray()); // ['draft v3', 'draft v2', 'draft v1']
```

## Function `cons`

Lisp-style constructor for `ConsList`: prepends `value` onto `tail`.

- `cons(value: T, tail?: ConsList<T>): ConsList<T>` — same as
  `tail.prepend(value)`; `tail` defaults to `ConsList.empty`

```js
const { cons } = metautil;

const list = cons(1, cons(2, cons(3)));
console.log(list.toArray()); // [1, 2, 3]
console.log(list.value); // 1
console.log(list.tail.value); // 2
```

## Function `uncons`

Inverse of `cons`: splits a `ConsList` into head and tail.

- `uncons(list: ConsList<T>): Uncons<T>` — same as `list.uncons()`

```js
const { cons, uncons } = metautil;

const list = cons(1, cons(2, cons(3)));
const { value, tail } = uncons(list);
console.log(value); // 1
console.log(tail.toArray()); // [2, 3]
console.log(cons(value, tail).toArray()); // [1, 2, 3]
```

## Class `ListNode`

Low-level doubly-linked node. Callers own head/tail/size invariants;
mutating `prev` / `next` directly can corrupt any structure that uses
the node.

- `constructor(value?: T)` — creates an unlinked node (`prev` / `next`
  are `null`)
- `value: T`
- `prev: ListNode<T> | null`
- `next: ListNode<T> | null`
- `append(value?: T): ListNode<T>` — splice a new node after this
- `prepend(value?: T): ListNode<T>` — splice a new node before this
- `unlink(): { prev, next }` — remove this from neighbors; clears links
- `seek(n?: number): ListNode<T> | null` — move `n` steps (`+` via
  `next`, `-` via `prev`); `0` returns this; non-integer or past the end
  → `null`
- `static create<T>(value?: T, prev?: ListNode<T> | null, next?: ListNode<T> | null): ListNode<T>` —
  allocate and wire neighbors (`prev.next` / `next.prev`)
- `static fromArray<T>(values: ArrayLike<T>): { head, tail, size }` —
  build a detached chain; empty → `{ head: null, tail: null, size: 0 }`
- `static copy<T>(node: ListNode<T>, count: number): { head, tail, next, size }` —
  clone `count` nodes starting from `node`; `next` is the first source
  node after the copied range (or `node` when `count` is invalid /
  non-positive)
- `static link(left: ListNode<T> | null, right: ListNode<T> | null): void` —
  link `left.next` / `right.prev`; null side is skipped

```js
const { ListNode } = metautil;

const a = new ListNode(1);
const b = ListNode.create(2, a);
console.log(a.next.value); // 2
console.log(b.prev.value); // 1
```

## Class `List`

A doubly-linked-list-backed sequence with a comprehensive API.
`append` / `prepend` are O(1); index-based operations are O(n).
Internally uses `ListNode`; the public API is value/index based and
does not expose nodes. Indexes and counts must be integers
(non-integers are ignored / no-op). Negative indexes count from the end
(`at(-1)` is the last element).

**Construction**

- `constructor()`
- `static of<T>(...values: Array<T>): List<T>`
- `static fromArray<T>(values: Array<T>): List<T>`
- `static merge<T>(...lists: Array<List<T>>): List<T>`

**CRUD / index**

- `append(...values: Array<T>): void`
- `prepend(...values: Array<T>): void`
- `insert(index: number, ...values: Array<T>): void`
- `delete(index: number, count?: number): void`
- `at(index: number): T | undefined`
- `set(index: number, value: T): void`

**Slicing**

- `drop(n: number): void` — drops first n (or last |n| if negative)
- `take(n: number): List<T> | null` — first n (or last |n| if negative);
  non-integer, `0`, or empty source → `null`
- `slice(start?: number, end?: number): List<T> | null` — non-integer
  bounds or empty range → `null`

**Rearranging**

- `rotate(n?: number): void` — positive rotates left, negative right
  (default 1); non-integer → no-op
- `swap(i: number, j: number): void`
- `move(from: number, to: number): void`
- `splitAt(index: number): { before: List<T>; after: List<T> }` —
  non-integer index treated as `0`
- `groupBy<K>(getKey: (value: T) => K): Map<K, List<T>>`

**Search / compare**

- `includes(value: T): boolean` — SameValueZero like
  `Array.prototype.includes` (`NaN` → `true`)
- `indexOf(value: T): number` — strict `===` (`NaN` → `-1`)
- `lastIndexOf(value: T): number` — strict `===`

**Bulk mutations**

- `remove(...values: Array<T>): number` — strict `===` match; returns
  how many nodes were removed
- `replace(oldValue: T, newValue?: T): void` — strict `===` match

**Ordering**

- `reverse(): void`
- `toReversed(): List<T>`
- `sort(compare?: (a: T, b: T) => number): void`
- `toSorted(compare?: (a: T, b: T) => number): List<T>`

**Functional**

- `map<U>(fn: (value: T, index: number) => U): List<U>`
- `flatMap<U>(fn: (value: T) => Iterable<U>): List<U>`
- `filter(fn: (value: T, index: number) => unknown): List<T>`
- `reduce(fn: (acc: T, value: T, index: number) => T): T` — seeds from
  the first element; throws `TypeError` on an empty list
- `reduce<U>(fn: (acc: U, value: T, index: number) => U, initial: U): U`
- `some(fn: (value: T, index: number) => unknown): boolean`
- `every(fn: (value: T, index: number) => unknown): boolean`
- `find(fn: (value: T, index: number) => unknown): T | undefined`
- `findIndex(fn: (value: T, index: number) => unknown): number`

**Stats**

- `sum(fn: (value: T) => number): number`
- `avg(fn: (value: T) => number): number`
- `min(compare: (a: T, b: T) => number): T | undefined`
- `max(compare: (a: T, b: T) => number): T | undefined`

**Utility**

- `isEmpty(): boolean`
- `clear(): void`
- `toArray(): Array<T>`
- `clone(): List<T>`
- `[Symbol.iterator](): IterableIterator<T>`
- `size: number`

```js
const list = List.fromArray([1, 2, 3, 4, 5]);
list.append(6);
list.prepend(0);
console.log(list.toArray()); // [0, 1, 2, 3, 4, 5, 6]
console.log(list.filter((v) => v % 2 === 0).toArray()); // [0, 2, 4, 6]
console.log(list.reduce((acc, v) => acc + v, 0)); // 21

const grouped = list.groupBy((v) => v % 3);
console.log(grouped.get(0).toArray()); // [0, 3, 6]
```

**Use case: playlist manager**

```js
const playlist = List.fromArray(['intro', 'verse', 'chorus', 'outro']);

playlist.move(3, 0); // move 'outro' to the front
console.log(playlist.toArray()); // ['outro', 'intro', 'verse', 'chorus']

console.log(playlist.find((track) => track.startsWith('ch'))); // 'chorus'
```

## Class `CircularBuffer`

Growable circular (ring) buffer with power-of-two capacity. Shared engine
for `Deque`, `Queue`, and `Stack`. O(1) ops at both ends via masked index
wrap — Array-like names: `unshift` / `push` / `shift` / `pop`.

- `constructor()`
- `static fromArray<T>(values: Array<T>): CircularBuffer<T>`
- `unshift(value: T): void` — insert at the front
- `push(value: T): void` — insert at the back
- `shift(): T | undefined` — remove and return the front element
- `pop(): T | undefined` — remove and return the back element
- `at(index: number): T | undefined` — Array-like index access (`-1` is last)
- `isEmpty(): boolean`
- `includes(value: T): boolean`
- `every(fn: (value: T, index: number) => unknown): boolean` — whether
  `fn` returns a truthy value for every element
- `reduce(fn: (acc: T, value: T, index: number) => T): T` — Array-like;
  throws `TypeError` when empty without a seed
- `reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U` —
  explicit seed
- `clear(): void`
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>`
- `size: number`

```js
const buf = CircularBuffer.fromArray([1, 2, 3]);
buf.unshift(0);
buf.push(4);
console.log(buf.shift()); // 0
console.log(buf.pop()); // 4
console.log(buf.toArray()); // [1, 2, 3]
```

## Class `Deque`

Double-ended queue facade over `CircularBuffer`. Supports O(1) ops at
both ends with Array-like names (`unshift` / `push` / `shift` / `pop`).

- `constructor()`
- `static fromArray<T>(values: Array<T>): Deque<T>`
- `unshift(value: T): void` — insert at the front
- `push(value: T): void` — insert at the back
- `shift(): T | undefined` — remove and return the front element
- `pop(): T | undefined` — remove and return the back element
- `isEmpty(): boolean`
- `includes(value: T): boolean`
- `every(fn: (value: T, index: number) => unknown): boolean` — delegates
  to `CircularBuffer`
- `reduce(fn: (acc: T, value: T, index: number) => T): T` — Array-like;
  (delegates to `CircularBuffer`)
- `reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U`
- `clear(): void`
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>` — delegates to `CircularBuffer`
- `size: number`

```js
const deque = Deque.fromArray([1, 2, 3, 4, 5]);
deque.unshift(0);
deque.push(6);
console.log(deque.shift()); // 0
console.log(deque.pop()); // 6
console.log(deque.toArray()); // [1, 2, 3, 4, 5]
```

## Class `Queue`

FIFO (first in, first out) facade over `CircularBuffer`: `enqueue`
appends at the back, `dequeue` / `peek` operate at the front. Same O(1)
end costs as `CircularBuffer`.

- `constructor()`
- `static fromArray<T>(values: Array<T>): Queue<T>`
- `enqueue(value: T): void` — appends at the back
- `dequeue(): T | undefined` — removes and returns the front
- `peek(): T | undefined` — front element, does not remove
- `isEmpty(): boolean`
- `includes(value: T): boolean`
- `clear(): void`
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>` — delegates to `CircularBuffer`
- `size: number`

```js
const queue = new Queue();
queue.enqueue('a');
queue.enqueue('b');
queue.enqueue('c');
console.log(queue.peek()); // 'a'
console.log(queue.dequeue()); // 'a'
console.log(queue.size); // 2
```

**Use case: breadth-first traversal**

```js
const tree = {
  value: 1,
  children: [
    { value: 2, children: [{ value: 4, children: [] }] },
    { value: 3, children: [] },
  ],
};

const queue = new Queue();
queue.enqueue(tree);
const order = [];
while (!queue.isEmpty()) {
  const node = queue.dequeue();
  order.push(node.value);
  for (const child of node.children) queue.enqueue(child);
}
console.log(order); // [1, 2, 3, 4]
```

## Class `UnrolledList`

High-throughput FIFO queue backed by a singly-linked chain of fixed-size
array nodes. Nodes are allocated on demand and reused after draining.
Iteration, `includes` and `toArray` visit the live items in FIFO order.
`includes` finds `NaN` using SameValueZero.

- `constructor(options?: UnrolledListOptions)`
  - `options.nodeSize?: number` — positive integer items per node (default `1024`)
  - `options.poolSize?: number` — nonnegative integer limit on cached nodes (default `2`)
- `static fromArray<T>(values: Array<T>, options?: UnrolledListOptions): UnrolledList<T>`
- `enqueue(item: T): void` — append at the write end
- `dequeue(): T | undefined` — remove and return from the read end
- `peek(): T | undefined` — next item at the read end without removing
- `isEmpty(): boolean`
- `includes(value: T): boolean`
- `clear(): void` — drop all items and return extra nodes to the pool
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>`
- `size: number`

```js
const list = new UnrolledList({ nodeSize: 64, poolSize: 4 });
list.enqueue('a');
list.enqueue('b');
console.log(list.peek()); // 'a'
console.log(list.dequeue()); // 'a'
console.log(list.size); // 1
list.clear();
console.log(list.isEmpty()); // true
```

**Use case: event / task drain loop**

```js
const pending = new UnrolledList({ nodeSize: 256 });

const schedule = (task) => {
  pending.enqueue(task);
};

const drain = () => {
  let task = pending.dequeue();
  while (task !== undefined) {
    task();
    task = pending.dequeue();
  }
};
```

The list is iterable even when the first node is partly consumed.

```js
const queue = UnrolledList.fromArray([1, 2, 3], { nodeSize: 2 });
queue.dequeue();
console.log([...queue]); // [2, 3]
```

## Class `Stack`

LIFO (last in, first out) facade over `CircularBuffer`: `push` / `pop` /
`peek` operate at the back. Same O(1) end costs as `CircularBuffer`.

- `constructor()`
- `static fromArray<T>(values: Array<T>): Stack<T>`
- `push(value: T): void` — appends at the back
- `pop(): T | undefined` — removes and returns the back
- `peek(): T | undefined` — back element, does not remove
- `isEmpty(): boolean`
- `includes(value: T): boolean`
- `every(fn: (value: T, index: number) => unknown): boolean` — delegates
  to `CircularBuffer`
- `reduce(fn: (acc: T, value: T, index: number) => T): T` — Array-like;
  (delegates to `CircularBuffer`)
- `reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U`
- `clear(): void`
- `toArray(): Array<T>`
- `[Symbol.iterator](): IterableIterator<T>` — delegates to `CircularBuffer`
- `size: number`

```js
const stack = new Stack();
stack.push(1);
stack.push(2);
stack.push(3);
console.log(stack.peek()); // 3
console.log(stack.pop()); // 3
console.log(stack.size); // 2
```

**Use case: balanced brackets validator**

```js
function isBalanced(input) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const stack = new Stack();
  for (const char of input) {
    if ('([{'.includes(char)) stack.push(char);
    else if (char in pairs && stack.pop() !== pairs[char]) return false;
  }
  return stack.isEmpty();
}

console.log(isBalanced('{[()]}')); // true
console.log(isBalanced('{[(])}')); // false
```

## Class `Trie`

Prefix tree (trie) for string keys with optional associated values.
Supports exact lookup, deletion with branch pruning, and prefix
autocomplete via `complete`.

- `readonly size: number` — number of stored keys
- `insert(word: string, value?: T): this` — store key (default value
  `true` when `T` defaults to `boolean`); throws `TypeError` if `word`
  is not a string
- `delete(word: string): boolean` — remove key and prune empty branches
- `clear(): void`
- `isEmpty(): boolean`
- `has(word: string): boolean` — exact key present
- `get(word: string): T | undefined` — associated value, or `undefined`
  if missing
- `complete(prefix: string): Array<string>` — all keys with the given
  prefix

```js
const trie = new Trie();
trie.insert('cat');
trie.insert('car', 42);
trie.insert('card');

trie.has('car'); // true
trie.get('car'); // 42
trie.complete('ca'); // ['cat', 'car', 'card'] (order may vary)
trie.delete('car'); // true
trie.size; // 2
```

## Array utilities

### `sample(array: Array<unknown>, random?: Function): unknown`

```js
const cards = ['🂡', '🃒', '🂮', '🂷', '🃚'];
const card = sample(cards);
```

### `shuffle(array: Array<unknown>, random?: Function): Array<unknown>`

```js
const players = [{ id: 10 }, { id: 12 }, { id: 15 }];
const places = shuffle(players);
```

### `projection(source: object, fields: Array<string>): Record<string, unknown>`

```js
const player = { name: 'Marcus', score: 1500, socket };
const playerState = projection(player, ['name', 'score']);
```

### `partitionPoint<T>(list: ArrayLike<T>, isBefore: (item: T) => unknown): number`

Binary search in a partitioned list: every item for which `isBefore` is
truthy comes before every item for which it is falsy, as in a sorted array.
Returns the index of the first item that is not before: `list.length` when
all items are before and `0` for an empty list. Calls `isBefore` O(log n)
times and works on arrays, typed arrays and other array-likes. The partition
is not checked: the result for an unpartitioned list is unspecified.

```js
const sorted = [1, 3, 3, 7];
const lower = partitionPoint(sorted, (item) => item < 3); // 1
const upper = partitionPoint(sorted, (item) => item <= 3); // 3
const found = lower < sorted.length && sorted[lower] === 3; // true
const index = partitionPoint(sorted, (item) => item <= 5); // 3
sorted.splice(index, 0, 5); // [1, 3, 3, 5, 7], still sorted
```

A `lowerBound(list, test)` that returns the first index where `test` holds
is `partitionPoint(list, (item) => !test(item))`.

### `chunksOf<T>(list: ReadonlyArray<T>, size: number): Array<Array<T>>`

Splits an array into consecutive parts of `size` items; the last part holds
the remainder. An empty array gives `[]`, there are no empty parts. The parts
are new arrays (shallow copies) and the input is not changed. Throws
`TypeError` unless `list` is an array and `size` is a positive safe integer:
copy other collections first, for example `chunksOf([...set], 64)`.

```js
chunksOf([1, 2, 3, 4, 5], 2); // [[1, 2], [3, 4], [5]]
for (const batch of chunksOf(ids, 64)) {
  await Promise.all(batch.map(load));
}
```

## Bounded collections

A `Map` or a `Set` iterates in insertion order, so it is a bounded FIFO or
LRU cache once its oldest entries are evicted. These functions work on the
caller's own collection instead of a cache class: the reads, the eviction
policy and the collection type stay with the caller.

- `trimOldest(collection: Map | Set, capacity: number, onEvict?): void`
  deletes the oldest entries until `collection.size <= capacity`.
- `remember<K, V>(map: Map<K, V>, key: K, value: V, capacity: number, onEvict?): V`
  stores `value` as the newest entry (an existing key moves to the end),
  evicts the oldest entries above `capacity` and returns `value`. With
  `capacity` `0` nothing is kept.
- `onEvict(key, value): void` is called for each evicted entry, the oldest
  first, after the entry is removed; for a `Set` both arguments are the
  value. Use it to release what an entry holds or to delete the entry from
  other indexes. It may change the collection, also delete the same key
  again or put the entry back to keep it. One call visits at most as many
  entries as the collection had, so it always ends, and the collection stays
  above `capacity` when too many entries are put back. The pass includes the
  entry that `remember` has just stored: it is evicted when all older ones
  are put back. A value that `remember` replaces under its own key is not
  evicted, so refreshing an entry does not call it. An error it throws
  propagates: that entry is already removed, later entries stay until the
  next call.

`capacity` is a non-negative safe integer or `Infinity`. Any other value
throws `TypeError` before the collection is changed: `size > NaN` is always
false, so a miscalculated capacity would silently remove the bound.
`Set.add` and `Map.set` do not move an existing entry: only `remember`
refreshes its position.

```js
const CAPACITY = 1000;
const cache = new Map();

// FIFO: the entry inserted first is evicted first
cache.set(key, value);
trimOldest(cache, CAPACITY);

// LRU: a write and a hit make the entry the newest
remember(cache, key, value, CAPACITY);
const read = (key) => {
  const value = cache.get(key);
  if (value !== undefined) remember(cache, key, value, CAPACITY);
  return value;
};

// Bounded Set of the latest ids
const seen = new Set();
seen.add(id);
trimOldest(seen, CAPACITY);

// Release what an evicted entry holds
remember(handles, path, handle, CAPACITY, (path, handle) => handle.close());
```

## Class `Semaphore`

Limit the number of concurrent operations with `run(fn, signal?)`. It
returns a promise and releases the slot after the callback settles,
including on failure.

```js
const semaphore = new Semaphore({ concurrency: 3, size: 20, timeout: 1500 });
const results = await Promise.all(
  jobs.map((job) => semaphore.run(() => processJob(job))),
);
```

- `concurrency` is the positive integer number of slots.
- `size` is the maximum number of queued requests. The default of `0`
  rejects immediately when all slots are taken.
- `timeout` limits time in the queue in milliseconds. The default of `0`
  waits indefinitely when there is room in the queue.
- `counter` counts free slots, `pending` counts queued requests and `empty`
  is true when all slots are free. These properties are read-only.
- `take(signal?)` acquires a free slot synchronously and returns `null`.
  Only a queued request returns a promise. A full queue throws immediately.
  An already aborted signal throws its reason before acquiring a slot.
- `enter(signal?)` always returns a promise for the same acquisition,
  including immediate success and failure.
- `cancelPending(reason?)` rejects everyone waiting with the given reason
  (default `AbortError`). It leaves active slots and future admissions alone.
- `leave()` passes a slot to the oldest waiter or returns it to the semaphore.
  Pair each successful manual acquisition with one `leave()` in `finally`.

```js
const wait = semaphore.take(signal);
if (wait) await wait;
try {
  await perform();
} finally {
  semaphore.leave();
}
```

All three acquisition methods reject a cancelled wait with `signal.reason`.
`run` starts the callback immediately when a slot is free and never starts
it after a cancelled wait. To limit how long a caller waits for a response,
use `timeoutify(semaphore.run(work), ms)`. The slot stays occupied until
`work` settles. Pass the signal into the work itself if it supports
cancellation.

If a project's zero timeout means immediate refusal, configure
`size: timeout === 0 ? 0 : size`. During shutdown, stop new submissions
in the application before calling `cancelPending`.

## Class `KeyedSemaphore`

A `Semaphore` per key. Every key has its own slots and queue, so keys never
wait for each other. All keys share the options of the constructor unless a
call passes options for its key. A key is tracked only while one of its
slots is taken: an idle key leaves nothing behind.

Run the tasks of one key one at a time, in call order. A failed task does
not stop the next one:

```js
const chats = new KeyedSemaphore({
  concurrency: 1,
  size: Number.MAX_SAFE_INTEGER,
});
const save = (chatId, message) =>
  chats.run(chatId, () => storage.append(chatId, message));
```

Refuse work above a limit per key. The default `size` of `0` does not queue:

```js
const transfers = new KeyedSemaphore({ concurrency: 4 });
try {
  await transfers.run(token, () => upload(stream));
} catch (error) {
  // 'Semaphore queue is full' for the fifth concurrent upload of a token
}
```

Keep the queues of many names in one instance, each name with its own
options. A name that changes its options keeps the old limit until it is
idle, with no call running or waiting. Under steady load that may never
happen:

```js
const queues = new KeyedSemaphore();
const call = (name, options, handler, signal) =>
  queues.run(name, handler, signal, options);
await call('chat/send', { concurrency: 10, size: 100, timeout: 5000 }, send);
```

- `constructor(options?)` takes the options of `Semaphore`,
  `{ concurrency, size = 0, timeout = 0 }`, as the default for every key.
  Invalid options throw a `TypeError` here. Without them every new key needs
  its own options.
- `take(key, signal?, options?)`, `enter(key, signal?, options?)`,
  `leave(key)` and `run(key, fn, signal?, options?)` work like the
  `Semaphore` methods for the slots of that key. Keys are compared like `Map`
  keys and can be any value.
- `options` are the `Semaphore` options of that key. They apply when the key
  starts being tracked and replace the default as a whole, without merging.
  A tracked key keeps the options it started with: `options` passed for it
  are ignored and not checked until the key is idle again. Invalid options
  for a new key, or no options at all, throw a `TypeError` and the key stays
  untracked. Pass `undefined` for `signal` to give options without a signal.
- `leave(key)` forgets the key when its last slot is returned. It throws
  `Semaphore over-release` for a key that holds no slot.
- `cancelPending(reason?)` rejects everyone waiting for any key. Taken slots
  stay taken until `leave`.
- `get(key)` returns the `Semaphore` of a tracked key or `undefined`. Read
  `counter`, `pending` and `empty` from it, and `concurrency`, `size` and
  `timeout` for the options in force. Acquire and release only through the
  keyed methods.
- `count` is the number of tracked keys. It returns to `0` when every slot
  is returned.

A waiter that times out or is cancelled keeps the key tracked while others
hold its slots. `run` checks the signal again after the wait, so a cancelled
task does not start even when its slot is released in the same turn. A call
refused for an idle key, such as one with an already aborted signal, does
not start tracking it.

## Class `TokenBucket`

A rate limiter that only counts: no timers and no promises. The bucket
starts full, refills at `rate` tokens per second up to `capacity` and each
`take` either removes its cost or refuses.

Limit events per second with a burst:

```js
const signals = new TokenBucket({ rate: 100, capacity: 200 });
if (!signals.take()) throw new Error('Too many requests');
```

Limit a bitrate by spending one token per byte:

```js
const relay = new TokenBucket({ rate: bitrate / 8 });
if (relay.take(packet.length)) socket.send(packet);
else dropped += packet.length;
```

- `constructor({ rate, capacity, now = Date.now() })`: `rate` and `capacity`
  are positive finite numbers and can be fractional. `capacity` defaults to
  `rate`, but not less than `1`. It must be at least the largest cost, or
  `take` never grants that cost. `now` is the starting time in milliseconds.
  Invalid options throw a `TypeError`.
- `take(cost = 1, now = Date.now()): boolean` adds the tokens earned since
  the previous call, then removes `cost` tokens and returns `true`. When
  fewer are available it returns `false` and removes nothing. A cost above
  `capacity` always returns `false`, a cost of `0` always returns `true`.
  A negative or non-finite `cost` and a non-finite `now` throw a `TypeError`.
- `tokens: number` is the amount available as of the last `take`, from `0` to
  `capacity`. It does not read the clock.

Pass `now` from the same millisecond clock to the constructor and every
`take` to control time, for example in tests. When `now` is earlier than the
latest time seen, nothing is added and the latest time stays the reference,
so timestamps that arrive out of order do not earn the same interval twice.
When it is more than a minute earlier, the clock was set back: nothing is
added and refill continues from the new time. With integer rates, costs and
timestamps the count is exact: taking one token every 100 ms at `rate: 10`
never fails.

## Strings utilities

- `replace(str: string, substr: string, newstr: string): string`
- `between(s: string, prefix: string, suffix: string): string`
- `split(s: string, separator: string): [string, string]`
- `isFirstUpper(s: string): boolean`
- `isFirstLower(s: string): boolean`
- `isFirstLetter(s: string): boolean`
- `toLowerCamel(s: string): string`
- `toUpperCamel(s: string): string`
- `toLower(s: string): string`
- `toCamel(separator: string): (s: string) => string`
- `spinalToCamel(s: string): string`
- `snakeToCamel(s: string): string`
- `isConstant(s: string): boolean`
- `fileExt(fileName: string): string`
- `trimLines(s: string): string`
- `toLogLine(text: string, limit?: number): string` — see
  [Log utilities](#log-utilities)

## Units utilities

- `bytesToSize(bytes: number): string`
- `sizeToBytes(size: string): number`

```js
const size = bytesToSize(100000000);
const bytes = sizeToBytes(size);
console.log({ size, bytes });
// { size: '100 MB', bytes: 100000000 }
```

| Symbol | zeros | Unit      |
| -----: | ----: | --------- |
|     yb |    24 | yottabyte |
|     zb |    21 | zettabyte |
|     eb |    18 | exabyte   |
|     pb |    15 | petabyte  |
|     tb |    12 | terabyte  |
|     gb |     9 | gigabyte  |
|     mb |     6 | megabyte  |
|     kb |     3 | kilobyte  |

## Class `Emitter`

`emit` calls listeners in registration order. It returns a promise that
waits for asynchronous listeners and rejects if a listener throws or rejects.
A synchronous throw still lets the other listeners run. Emitting `error`
without listeners rejects with the supplied error.

In TypeScript, `new Emitter<{ message: string; ready: void }>()` checks event
names and payloads, including values from `toPromise` and `toAsyncIterable`.

- Events:
  - `constructor(options?: { maxListeners?: number })`
  - `emit(eventName: EventName, data: unknown): Promise<void>`
  - `on(eventName: EventName, listener: Listener): void`
  - `once(eventName: EventName, listener: Listener): void`
  - `off(eventName: EventName, listener?: Listener): void` — without
    `listener` removes all listeners of `eventName`
- Adapters:
  - `toPromise(eventName: EventName, signal?: AbortSignal): Promise<unknown>`
  - `toAsyncIterable(eventName: EventName, signal?: AbortSignal): AsyncIterable<unknown>`
- Utilities:
  - `clear(eventName?: EventName): void` — without `eventName` removes all
  - `listeners(eventName: EventName): Listener[]`
  - `listenerCount(eventName: EventName): number`
  - `eventNames(): EventName[]`

Examples:

```js
const ee = new Emitter();
ee.on('eventA', (data) => {
  console.log({ data });
  // Prints: { data: 'value' }
});
ee.emit('eventA', 'value');
```

```js
const ee = new Emitter();
setTimeout(() => {
  ee.emit('eventA', 'value');
}, 100);
const result = await ee.toPromise('eventA');
```

```js
const ee = new Emitter();
passReferenceSomewhere(ee);
const iterable = ee.toAsyncIterable('eventB');
for await (const eventData of iterable) {
  console.log({ eventData });
  break;
}
```

Both adapters detach their listeners on cancellation. `toPromise` rejects
with `signal.reason` if cancelled before the event. Cancelling an iterator
discards buffered events and rejects all pending reads with that reason,
or the next read if none are pending. Later reads report completion.

Events emitted before the iterator is created are not replayed. Events emitted
while `next()` is pending, or before it is called, are queued in order for
that iterator only. A source error rejects pending reads. If there are no
pending reads, the iterator delivers buffered events before reporting the
error once. Iterating over `error` itself delivers errors as values.
Break the loop or call `return()` to drop the buffer and detach listeners.

## License & Contributors

Copyright (c) 2017-2026 [Metarhia contributors](https://github.com/metarhia/metautil/graphs/contributors).
Metautil is [MIT licensed](./LICENSE).\
Metautil is a part of [Metarhia](https://github.com/metarhia) technology stack.
