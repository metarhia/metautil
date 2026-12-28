# Changelog

## [Unreleased][unreleased]

### 6.x API changes

- `getSignature` reads only the first destructured parameter and returns
  source keys even with aliases, defaults or additional arguments. It
  ignores object literals in the function body.
- `timeout`, `delay`, `timeoutify`, `Pool`, `Semaphore` and `Collector` require
  integer milliseconds in the range 0 to 2147483647. Check converted
  durations before passing them to these APIs.
- `Pool.remove(resource)` retires a registration even while leased.
  `maxPending` optionally limits the number of queued captures. See the
  README for migrating worker selection and exclusive leases from 5.x.
- `Semaphore.take(signal?)` returns `null` for immediate admission.
  `enter` keeps its promise contract. `run` starts work synchronously when
  a slot is free. Both `Semaphore` and `Pool` support `cancelPending(reason?)`.
- `delay` and `timeout` reject with `signal.reason` on cancellation. They
  start no timer when the signal is not an `AbortSignal`.
  `debounce` and `throttle` preserve calls scheduled by their own callbacks.
- `Pool.run(fn, signal?)` and `Semaphore.run(fn, signal?)` release resources
  after synchronous or asynchronous work. The signal also works with manual
  `capture` and `enter`. Both queues support constant-time cancellation.
  A queued task does not start when its signal aborts before it is run.
- Replace `semaphore.queue.length` with `semaphore.pending`. The queue is
  private and the semaphore's configuration and counters are read-only.
  `Pool.pending` reports the same metric for resource requests.
- `Collector` takes a snapshot of string keys, validates empty results, awaits
  async validators and rejects on every thrown value. Its signal carries the
  failure reason. `abort()` defaults to an `AbortError`.
- `Emitter.emit` rejects with the original unhandled error. An async iterator
  reports an error that arrived between reads after delivering buffered events.
  `toPromise` and `toAsyncIterable` now accept an optional `AbortSignal`.
- Node supports named imports of the public CommonJS API. Browser exports
  exclude internal helpers, including `UnrolledNode` and `NodePool`.
- `UnrolledList` adds iteration, `toArray` and `includes`. It checks node and
  pool sizes and allocates nodes on demand.
- `projection` and `serializeArguments` preserve own `__proto__` fields.
- TypeScript declarations track pool resources, event payloads, collector
  fields, callback arguments and asynchronous results.

### Other changes

Invalid input now fails closed. These calls used to succeed or throw for a
different reason:

- `Semaphore.leave()` with no permit and no waiter throws
  `Semaphore over-release` and does not change `counter`
- `ipToInt` returns `NaN` for non-canonical IPv4 (leading zeros, trailing
  junk, out-of-range octets, whitespace, wrong arity)
- `collect(['a', 'a'])` throws `TypeError` before a timer starts
- `Result.fail(null)` and `Result.fail(undefined)` stay failures
- `validateToken` returns `false` for tokens shorter than the 4-character
  checksum instead of throwing
- `CircularBuffer.reduce` / `ConsList.reduce` treat an explicit `undefined`
  initial value as present, matching `Array.prototype.reduce`
- `List.reduce` without an initial value seeds from the first element and
  throws `TypeError` on an empty list, like `CircularBuffer` / `ConsList`.
  It used to start from `undefined`

- `timeoutify` clears its timer on fulfillment, rejection, and timeout
  without an unhandled rejection. It does not cancel the original operation
- `Emitter` snapshots listeners and drops `once` callbacks before they run.
  A listener past `maxListeners` is not registered. `listeners()` returns a
  copy
- `toAsyncIterable` delivers one FIFO sequence per iterator, including
  `undefined`, and buffers until `return` / `throw`. A slow consumer can
  retain every unread event. Break or `return()` to detach listeners
- `Collector` shares one completion promise, treats own `undefined` as
  present, stores `__proto__` as an own field, and clears its timeout on
  success, failure, and abort. `signal` aborts on every failure, including
  an error thrown by `validate`
- `Semaphore` validates options, keeps `timeout: 0` as an indefinite wait,
  and hands the permit to the oldest waiter
- `Pool.add` satisfies the oldest queued `capture` when every current
  resource is leased. A timeout removes only that waiter
- `deserializeHash` / `validatePassword` reject malformed or oversized
  scrypt parameters before key derivation. `getX509names` accepts a missing
  SAN. `statOrNull` propagates errors other than `ENOENT` and `ENOTDIR`
- `parseCookies` keeps `=` inside a value. `flatObject` / `unflatObject`
  do not write inherited prototypes
- `includes` on `CircularBuffer`, `Queue`, `Deque`, `Stack`, `List`, and
  `ConsList` uses SameValueZero like `Array.prototype.includes`, so it finds
  `NaN`. `indexOf`, `lastIndexOf`, `member`, `remove`, and `replace` stay
  strict `===`
- Extended `UnrolledList` with `peek`, `isEmpty`, `clear`
- Extended `UnrolledList` with `fromArray`
- Added `Result.match` and number/string coercion via `Symbol.toPrimitive`
- Fixed `parseHost` for IPv6 hosts: `[::1]:8080` → `::1`
- Fixed `Semaphore` with `timeout: 0`: wait indefinitely instead of rejecting
- Fixed `Semaphore` timeout to remove the timed-out waiter, not queue head
- Made `Semaphore.empty` a read-only getter derived from queue and counter
- Optimized `Semaphore` hand-off: resolve next waiter without `setTimeout`
- Fixed `Collector` option `reassign: true` (was ignored)
- Fixed `Collector` to run `validate` once, also when awaited before done
- Predicates in `List`, `ConsList`, `CircularBuffer`, `Deque`, `Stack`
  accept truthy/falsy results like Array methods
- Fixed `Pool` to hand out falsy resources (`0`, `''`, `false`)
- Optimized `Pool`: O(1) `next()` when nothing is free, faster `add`/`isFree`
- Optimized `replace` (up to 1.7x), `List.map`, `ConsList.toArray`, `throttle`
- `Emitter.clear`, `listeners`, `listenerCount` accept `''` and `0` as names
- Parse integers with radix 10 in `duration`, `parseEvery`, `parseRange`
- `namespaceByPath` returns falsy values (`0`, `''`) instead of `null`
- Fixed typings: `EventIterator` / `EventIterable` are not package exports
- Fixed `Result[Symbol.toPrimitive]` typing: hints are number/string/default
- Removed unreachable checks in `Pool` release
- Made `httpApiCall` tests local; live API tests opt-in: `METAUTIL_LIVE_TESTS`
- Removed tests that asserted nothing or duplicated other tests
- Added `isEventDay`: tells the day of an event from another day, for both of
  which `nextEvent` can return `0`
- Fixed `nextEvent` for minutes without an hour: `:05` at 12:30 gives the
  time to 13:05 instead of a negative number, or `-1` when the day of the
  event ends before that
- Added `toLogLine` and `errorToLog`: a text or a thrown value with its
  causes for a log, without line breaks, control characters and long texts
  that come from a client
- Added `KeyedSemaphore`: a `Semaphore` per key, created on first use and
  forgotten when the key has no holders, with default options for all keys
  and optional options per key
- Added `TokenBucket`: a rate limiter with a burst capacity, weighted
  `take(cost, now)` and an injectable clock, without timers
- Added `partitionPoint`: binary search for the boundary of a partitioned
  (sorted) array-like
- Added `chunksOf`: split an array into consecutive parts of a fixed size
- Added `trimOldest` and `remember`: bound a `Map` or `Set` used as a FIFO
  or LRU cache by evicting the oldest entries, with an optional callback
  for each evicted entry
- Added `isIntegerInRange`: check that a value is a safe integer within
  inclusive bounds, from `0` by default
- Added `until`: poll a sync or async probe until it is truthy or a deadline
  passes, with a configurable interval and `AbortSignal` support
- Added `untilAborted`: settle like a promise or reject with `signal.reason`
  as soon as an optional `AbortSignal` aborts, without leaking the listener
- Added `anySignal`: combine optional abort signals, returning `undefined`
  for none and the signal itself for one; falls back to `AbortController`
  on runtimes without `AbortSignal.any`
- Added `bytesToHex` and `hexToBytes`: strict lowercase hex codec for
  `Uint8Array`, the decoder returns `null` for malformed text
- Added `bytesToBase64url` and `base64urlToBytes`: unpadded base64url codec
  for `Uint8Array`, the decoder accepts only the canonical text, else `null`.
  Both codecs use the methods of `Uint8Array` or `Buffer` where they exist
- Added `concatBytes`: joins `Uint8Array` parts into a new array and throws
  `TypeError` for any other part
- Added `toBytes`: zero-copy `Uint8Array` over a typed array, `DataView`,
  `ArrayBuffer` or `SharedArrayBuffer` of any realm, `null` for other values
- Added `isPlainObject`: objects with a `null` or `Object.prototype` prototype,
  including objects created in another realm
- Added `hasExactKeys`: a plain object has exactly the given own enumerable
  keys, in any order
- Added `ipToBytes` and `bytesToIp`: strict IPv4 and IPv6 text to bytes and
  bytes to canonical RFC 5952 text, also in the browser module
- Added `isLoopback`: tells `localhost`, `*.localhost`, `127.0.0.0/8`, `::1`
  and IPv4-mapped loopback by the text of a host name or an address
- Added `ipNetwork`: the key of a client for rate and connection limits, an
  IPv4 address or an IPv6 `/64` network, the same for a mapped IPv4 address
- Added `deepFreeze`: freezes nested plain objects and arrays, safe for
  cycles, shared references and deep nesting, and leaves class instances and
  live objects such as timers and signals as they are. It is for data: objects
  under symbol keys and in non-enumerable properties are not frozen, accessors
  may be called
- Added `resolveRange`: applies the result of `parseRange` to a resource
  size and returns inclusive byte positions, or `null` when none is selected
- `parseRange` returns `{}` for a unit other than `bytes`, for several ranges
  and for bounds that are not decimal

## [6.0.0-alpha.0][] - 2026-08-08

- Reworked `Pool` with exclusive `Lease` handles: privatized internals
- Replaced internal `LinkedList` with public `ListNode`
- Reworked `List` as a value/index facade over `ListNode`
- Updated `List` public API: drop unneeded methods
- Renamed `ConsList.reverse` to `toReversed`
- Added `Struct.immutable` / `Struct.mutable`
- Added `Result` class: container for value or error
- Added `ConsList` class with `cons` / `uncons`: immutable cons-list
- Extended `ConsList` with `filter`, `find`, `some`, `every`
- Added `CircularBuffer` class: growable ring buffer with O(1)
- Added `Deque` class: double-ended facade over `CircularBuffer`
- Added `Queue` class: FIFO facade over `CircularBuffer`
- Added `Stack` class: LIFO facade over `CircularBuffer`
- Added `UnrolledList` class: high-throughput FIFO (pooled unrolled list)
- Added `Trie` class: prefix tree for string keys with optional values
- Extended `CircularBuffer`, `Deque`, `Stack` with `every`, `reduce`
- Aligned `ConsList` / `CircularBuffer` `reduce` with Array semantics
- Added `throttle` and `debounce` returning `{ fn, cancel, flush }`
- Extended `Error` with `options.name` (defaults to constructor name)
- Included browser-safe data structures and `Struct` in `metautil.mjs`
- Fixed `timeout` / `delay` reject with `AbortError`, clean up listeners
- In `timeoutify` timer expiry keep `code: 'ETIMEOUT'`
- Fixed `Collector.timeout` instance field to mirror constructor options
- Fixed unbounded memory consumption in `receiveBody`: default 10MB
- Optimized `projection` to build the result object directly
- Hardened null checks in `Collector`, `ConsList`, `Pool`, `Semaphore`
- Added Node.js 26 to CI

## [5.5.2][] - 2026-03-15

- Made randomPrefetcher implementations compatible between node and browser
- Optimized generateKey for Node and browser
- Fix test: use stable file for md5 test
- Renamed metarhia-skills to metaskills
- Applied JavaScript code style optimizations

## [5.5.1][] - 2026-03-09

- Fix generateUUID: randomUUID call from crypto
- Updated dependencies
- Rebuild with mew bundler for web
- Fixed README: getX509 → getX509names, Pool.next exclusive parameter
- Added metautil.js to package files for npm publish

## [5.5.0][] - 2026-02-09

- Fixed metautil.d.ts: getX509names, Pool.next
- Added metarhia-build devDependency for library bundling
- Added build and link npm scripts
- Prepared first single-file build: metautil.mjs

## [5.4.0][] - 2025-09-15

- Added firstKey: returns the first key in an object that starts with a letter
- Added isInstanceOf: checks if an object is an instance of a constructor
- Updated dependencies
- Fixed deprecated `NodeJS.Timer` type to `NodeJS.Timeout`
- Updated Node.js engine requirement to `>=18`

## [5.3.0][] - 2025-07-28

- Added `fileExists` and `exists`
- Improve timeoutify
- Update dependencies

## [5.2.5][] - 2025-05-21

- Add node.js 24 to CI
- Update dependencies

## [5.2.4][] - 2024-09-12

- Update eslint/prettier/metarhia configs

## [5.2.3][] - 2024-08-30

- Update eslint to 9.x and prettier with configs
- Add node.js 22 to CI
- Add await for res.json()

## [5.2.2][] - 2024-04-26

- Fix Content-length on httpApiCall
- Fix memory-leak on fetch
- Validate collected data
- Update dependencies

## [5.2.1][] - 2024-02-10

- Fixed abort handling in `Collector`
- Fixed `Pool`: release captured items to queue
- Update dependencies

## [5.2.0][] - 2023-12-20

- Added `defaults` to `Collector` options
- Collector: fix signel getter
- Collector: use `Signal.timeout` instead of `setTimeout`
- Collector: add `.signal: AbortSignal` and `abort()`

## [5.1.0][] - 2023-12-17

- Support waiting for promise in `Collector.wait`
- Add `reassign: boolean` to `Collector` options

## [5.0.0][] - 2023-12-10

- Changed `Semaphore` signature, moved all parameters to `options`
- Changed `generateKey` parameter order
- Replaced `node:http/https` with node native `fetch` for `httpApiCall`
- Move `EventEmitter` polyfill from metacom (with improvements)
- Added customHeaders option for `httpApiCall`
- Implemented async collection: `Collector`
- Fixed sync capture in `Pool`

## [4.0.1][] - 2023-11-18

- Fix package: add `dist.js`
- Fix browser support: change `global` to `globalThis`
- Deprecate `fetch` polyfill

## [4.0.0][] - 2023-11-17

- Add browser support
- Change IPv4 representation in integer
- Implement `intToIp`
- Update dependencies and add node.js 21

## [3.15.0][] - 2023-10-21

- Add error.code ETIMEOUT for timeouts

## [3.14.0][] - 2023-10-09

- Implement titeoutify

## [3.13.0][] - 2023-10-06

- Use buf.subarray instead of buf.slice
- Drop node.js 16 and 19, update dependencies
- Convert lockfileVersion 2 to 3

## [3.12.0][] - 2023-08-26

- Add `projection` to copy subset of fields
- Improve `random` and `cryptoRandom` contracts to `(min?, max?)`
- Copy `shuffle` implementation from `metarhia/common`
- Pass `random` function as parameter to `shuffle` and `sample`

## [3.11.0][] - 2023-07-22

- New utilities: `serializeArguments`, `httpApiCall`, `trimLines`
- New fs utilities: `directoryExists`, `ensureDirectory`
- Added `toBool` for converting promises to boolean

## [3.10.0][] - 2023-06-30

- Implement DomainError
- Improve `Error` class, add `{ cause, code }`
- Fix error handling in fetch

## [3.9.1][] - 2023-06-18

- Actualize all .d.ts typings and update short docs in README.md
- Optimize `nextEvent`, `sizeToBytes` (support `10kb` and `10 kB`)
- More checks/validation and tests for crypto submodule
- Refactor `generateKey` using `Uint8Array` for speed
- Use constant-time algorithm to compare CRC for security

## [3.9.0][] - 2023-06-16

- Implement `parseRange` for HTTP headers
- Restructure submodules

## [3.8.0][] - 2023-06-08

- Moved from impress: `getSignature` and `Error`
- Regroup submodules, new `error.js` and `oop.js`
- Implement `getX509names(cert): Array<string>`

## [3.7.3][] - 2023-06-05

- Fix fileExt to support dotfiles
- Update dependencies

## [3.7.2][] - 2023-04-29

- Drop node.js 14 support, add node.js 20
- Convert package_lock.json to lockfileVersion 2
- Update dependencies

## [3.7.1][] - 2023-03-12

- Use native UUID from `node:crypto`
- Remove `defaultHash` (empty string) in crypto module
- Use `crypto.randomInt` for `generateKey`
- Fix `fetch` polyfill

## [3.7.0][] - 2023-03-04

- Add `generateUUID` implementation
- Improve `AbortController` polyfill and use native if available

## [3.6.0][] - 2022-12-19

- Use native `fetch` from node.js if available
- Fix `fetch` polyfill to be compatible with node.js `fetch` implementation
- Use `receiveBody` in `fetch` polyfill
- Optimize `fileExt`

## [3.5.25][] - 2022-08-30

- Optimize `parseCookies`
- Improve code style, apply optimizations, update dependencies

## [3.5.24][] - 2022-08-30

- Add `isError(instance): boolean`
- Support POST requests with body and custom headers in `fetch()`

## [3.5.23][] - 2022-08-12

- Add `flatObject(sourceObject: object, fieldNames: Array<string>): object`
- Add `unflatObject(sourceObject: object, fieldNames: Array<string>): object;`

## [3.5.22][] - 2022-07-29

- New functions: `parseDay` and `parseMonth`
- Fixed and `parseEvery` and `nextEvent`, more tests cases
- Add year support to `Every` format
- Add function `flatObject(sourceObject: object, fieldNames: Array<string>): object`
- Add function `isHashObject(o: string | number | boolean | object): boolean`

## [3.5.21][] - 2022-06-27

- Update dependencies, eslint, and optimize package

## [3.5.20][] - 2022-05-09

- Fix isFirstUpper bug with special characters
- Add isFirstLower and isFirstLetter functions

## [3.5.19][] - 2022-03-15

- Add nodejs 17 to CI
- Update dependencies

## [3.5.18][] - 2022-01-29

- Fix semaphore bug with counter and queue

## [3.5.17][] - 2022-01-26

- Add function `nowDateTimeUTC(date?: Date, timeSep?: string): string`
- Add case functions: `toLower`, `toCamel`, `spinalToCamel`, and `snakeToCamel`
- Fixed floating bug in tests for `nowDateTimeUTC`

## [3.5.16][] - 2021-10-10

- Add `Pool` method `isFree(item: object): boolean`
- Add function `jsonParse(buffer: Buffer): object | null`
- Add function `receiveBody(req: IncomingMessage): Promise<string | null>`

## [3.5.15][] - 2021-09-23

- Fixed Pool infinite loop case
- Add simple `fetch` API implementation

## [3.5.14][] - 2021-09-21

- Fix bugs in Pool and add tests for important cases

## [3.5.13][] - 2021-09-20

- Wait for available (released) item in Pool with waiting timeout
- Pool: prevent to add duplicates and to release not captured items
- Regrouped utilities into modules and tests

## [3.5.12][] - 2021-09-18

- Pool implementation with round-robian and exclusive item capture/release
- Move parsePath from impress

## [3.5.11][] - 2021-09-09

- Add `namespaceByPath(namespace: object, path: string): object | null`
- Add `md5(fileName: string): Promise<string>`

## [3.5.10][] - 2021-08-25

- Add and optimize `bytesToSize` and `sizeToBytes` from metarhia/common
- Update dependencies

## [3.5.9][] - 2021-07-27

- Optimize Semaphore
- Add Semaphore properties: `concurrency: number` add `empty: boolean`

## [3.5.8][] - 2021-07-22

- Return `-1` if past events detected by `nextEvent`

## [3.5.7][] - 2021-07-21

- Initial implementation of `parseEvery`
- Initial implementation of `nextEvent`

## [3.5.6][] - 2021-07-18

- Move types to package root
- Publish signatures in README.md

## [3.5.5][] - 2021-07-09

- Add split and parseParams
- Update dependencies

## [3.5.4][] - 2021-05-24

- Semaphore default parameters
- Package maintenance

## [3.5.3][] - 2021-05-05

- Implement 'toLowerCamel' and 'toUpperCamel'
- Package maintenance and update dependencies

## [3.5.2][] - 2021-04-20

- Semaphore bug: remove promise from queue on timeout
- Improve typings: use object as dictionary, import without require

## [3.5.1][] - 2021-03-04

- Add typings

## [3.5.0][] - 2021-02-22

- Implemented `await delay(msec, signal)`
- Fix timeout behaviour to reject promise (throw)
- Generate errors on timeout and on abort timeout

## [3.4.0][] - 2021-02-21

- Implement simple polyfill for AbortController
- Support AbortController in `await timeout`

## [3.3.0][] - 2021-02-19

- Change library file structure
- Move Semaphore from metacom with fixes
- Move timeout function from metacom

## [3.2.0][] - 2021-02-03

- Add parseCookies (moved from impress/auth)
- Add hashPassword, validatePassword (moved from impress/security)

## [3.1.0][] - 2021-01-22

- Added isFirstUpper to check is first char an upper case letter
- Added isConstant to check is string UPPER_SNAKE case
- Added makePrivate to emulate protected fields for objects
- Added protect to freeze interfaces except listed

## [3.0.1][] - 2021-01-18

- Optimize buffering crypto random generator

## [3.0.0][] - 2021-01-06

- Forked from https://github.com/metarhia/common after 2.2.0
- Removed everything except what we need in impress and its dependencies

## [2.2.0][] - 2020-07-10

See this link for 2.2.0 and all previous versions:
https://github.com/metarhia/common/blob/master/CHANGELOG.md

[unreleased]: https://github.com/metarhia/metautil/compare/v6.0.0-alpha.0...HEAD
[6.0.0-alpha.0]: https://github.com/metarhia/metautil/compare/v5.5.2...v6.0.0-alpha.0
[5.5.2]: https://github.com/metarhia/metautil/compare/v5.5.1...v5.5.2
[5.5.1]: https://github.com/metarhia/metautil/compare/v5.5.0...v5.5.1
[5.5.0]: https://github.com/metarhia/metautil/compare/v5.4.0...v5.5.0
[5.4.0]: https://github.com/metarhia/metautil/compare/v5.3.0...v5.4.0
[5.3.0]: https://github.com/metarhia/metautil/compare/v5.2.5...v5.3.0
[5.2.5]: https://github.com/metarhia/metautil/compare/v5.2.4...v5.2.5
[5.2.4]: https://github.com/metarhia/metautil/compare/v5.2.3...v5.2.4
[5.2.3]: https://github.com/metarhia/metautil/compare/v5.2.2...v5.2.3
[5.2.2]: https://github.com/metarhia/metautil/compare/v5.2.1...v5.2.2
[5.2.1]: https://github.com/metarhia/metautil/compare/v5.2.0...v5.2.1
[5.2.0]: https://github.com/metarhia/metautil/compare/v5.1.0...v5.2.0
[5.1.0]: https://github.com/metarhia/metautil/compare/v5.0.0...v5.1.0
[5.0.0]: https://github.com/metarhia/metautil/compare/v4.0.1...v5.0.0
[4.0.1]: https://github.com/metarhia/metautil/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/metarhia/metautil/compare/v3.15.0...v4.0.0
[3.15.0]: https://github.com/metarhia/metautil/compare/v3.14.0...v3.15.0
[3.14.0]: https://github.com/metarhia/metautil/compare/v3.13.0...v3.14.0
[3.13.0]: https://github.com/metarhia/metautil/compare/v3.12.0...v3.13.0
[3.12.0]: https://github.com/metarhia/metautil/compare/v3.11.0...v3.12.0
[3.11.0]: https://github.com/metarhia/metautil/compare/v3.10.0...v3.11.0
[3.10.0]: https://github.com/metarhia/metautil/compare/v3.9.1...v3.10.0
[3.9.1]: https://github.com/metarhia/metautil/compare/v3.9.0...v3.9.1
[3.9.0]: https://github.com/metarhia/metautil/compare/v3.8.0...v3.9.0
[3.8.0]: https://github.com/metarhia/metautil/compare/v3.7.3...v3.8.0
[3.7.3]: https://github.com/metarhia/metautil/compare/v3.7.2...v3.7.3
[3.7.2]: https://github.com/metarhia/metautil/compare/v3.7.1...v3.7.2
[3.7.1]: https://github.com/metarhia/metautil/compare/v3.7.0...v3.7.1
[3.7.0]: https://github.com/metarhia/metautil/compare/v3.6.0...v3.7.0
[3.6.0]: https://github.com/metarhia/metautil/compare/v3.5.25...v3.6.0
[3.5.25]: https://github.com/metarhia/metautil/compare/v3.5.24...v3.5.25
[3.5.24]: https://github.com/metarhia/metautil/compare/v3.5.23...v3.5.24
[3.5.23]: https://github.com/metarhia/metautil/compare/v3.5.22...v3.5.23
[3.5.22]: https://github.com/metarhia/metautil/compare/v3.5.21...v3.5.22
[3.5.21]: https://github.com/metarhia/metautil/compare/v3.5.20...v3.5.21
[3.5.20]: https://github.com/metarhia/metautil/compare/v3.5.19...v3.5.20
[3.5.19]: https://github.com/metarhia/metautil/compare/v3.5.18...v3.5.19
[3.5.18]: https://github.com/metarhia/metautil/compare/v3.5.17...v3.5.18
[3.5.17]: https://github.com/metarhia/metautil/compare/v3.5.16...v3.5.17
[3.5.16]: https://github.com/metarhia/metautil/compare/v3.5.15...v3.5.16
[3.5.15]: https://github.com/metarhia/metautil/compare/v3.5.14...v3.5.15
[3.5.14]: https://github.com/metarhia/metautil/compare/v3.5.13...v3.5.14
[3.5.13]: https://github.com/metarhia/metautil/compare/v3.5.12...v3.5.13
[3.5.12]: https://github.com/metarhia/metautil/compare/v3.5.11...v3.5.12
[3.5.11]: https://github.com/metarhia/metautil/compare/v3.5.10...v3.5.11
[3.5.10]: https://github.com/metarhia/metautil/compare/v3.5.9...v3.5.10
[3.5.9]: https://github.com/metarhia/metautil/compare/v3.5.8...v3.5.9
[3.5.8]: https://github.com/metarhia/metautil/compare/v3.5.7...v3.5.8
[3.5.7]: https://github.com/metarhia/metautil/compare/v3.5.6...v3.5.7
[3.5.6]: https://github.com/metarhia/metautil/compare/v3.5.5...v3.5.6
[3.5.5]: https://github.com/metarhia/metautil/compare/v3.5.4...v3.5.5
[3.5.4]: https://github.com/metarhia/metautil/compare/v3.5.3...v3.5.4
[3.5.3]: https://github.com/metarhia/metautil/compare/v3.5.2...v3.5.3
[3.5.2]: https://github.com/metarhia/metautil/compare/v3.5.1...v3.5.2
[3.5.1]: https://github.com/metarhia/metautil/compare/v3.5.0...v3.5.1
[3.5.0]: https://github.com/metarhia/metautil/compare/v3.4.0...v3.5.0
[3.4.0]: https://github.com/metarhia/metautil/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/metarhia/metautil/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/metarhia/metautil/compare/v3.1.0...v3.2.0
[3.1.0]: https://github.com/metarhia/metautil/compare/v3.0.1...v3.1.0
[3.0.1]: https://github.com/metarhia/metautil/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/metarhia/metautil/compare/v2.2.0...v3.0.0
[2.2.0]: https://github.com/metarhia/common/releases/tag/v2.2.0
