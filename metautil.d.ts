import { IncomingMessage } from 'node:http';
import { ScryptOptions, X509Certificate } from 'node:crypto';

type Strings = Array<string>;
type Dictionary = Record<string, unknown>;
type Cookies = Record<string, string>;
type Headers = Record<string, string>;

// Submodule: async

export const toBool: [() => boolean, () => boolean];
export function timeout(msec: number, signal?: AbortSignal): Promise<void>;
export function delay(msec: number, signal?: AbortSignal): Promise<void>;
export function timeoutify<T>(
  promise: PromiseLike<T>,
  msec: number,
): Promise<T>;

export type Truthy<T> = Exclude<T, false | 0 | 0n | '' | null | undefined>;

export interface UntilOptions {
  interval?: number;
  signal?: AbortSignal;
}

export function until<T>(
  probe: () => T | PromiseLike<T>,
  msec: number,
  options?: UntilOptions,
): Promise<Truthy<Awaited<T>>>;

export function untilAborted<T>(
  task: T | PromiseLike<T>,
  signal?: AbortSignal | null,
): Promise<Awaited<T>>;

export function anySignal(
  ...signals: Array<AbortSignal | null | undefined>
): AbortSignal | undefined;

export interface LimitControl<Args extends unknown[] = unknown[]> {
  fn: (...args: Args) => void;
  cancel: () => void;
  flush: () => void;
}

export function throttle<Args extends unknown[]>(
  fn: (...args: Args) => unknown,
  msec: number,
): LimitControl<Args>;

export function debounce<Args extends unknown[]>(
  fn: (...args: Args) => unknown,
  msec: number,
): LimitControl<Args>;

// Submodule: bytes

export function bytesToHex(bytes: Uint8Array): string;
export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null;
export function bytesToBase64url(bytes: Uint8Array): string;
export function base64urlToBytes(text: string): Uint8Array<ArrayBuffer> | null;
export function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer>;
export function toBytes(data: unknown): Uint8Array | null;

// Submodule: crypto

export function cryptoRandom(min?: number, max?: number): number;
export function random(min?: number, max?: number): number;
export function generateUUID(): string;
export function generateKey(possible: string, length: number): string;
export function crcToken(secret: string, key: string): string;

export function generateToken(
  secret: string,
  characters: string,
  length: number,
): string;

export function validateToken(secret: string, token: string): boolean;
export function serializeHash(hash: Buffer, salt: Buffer): string;

export interface HashInfo {
  params: ScryptOptions;
  salt: Buffer;
  hash: Buffer;
}

export function deserializeHash(phcString: string): HashInfo;
export function hashPassword(password: string): Promise<string>;
export function validatePassword(
  password: string,
  serHash: string,
): Promise<boolean>;
export function md5(fileName: string): Promise<string>;
export function getX509names(cert: X509Certificate): Strings;

// Submodule: datetime

export function duration(s: string | number): number;
export function nowDate(date?: Date): string;
export function nowDateTimeUTC(date?: Date, timeSep?: string): string;
export function parseMonth(s: string): number;
export function parseDay(s: string): number;
export function parseEvery(s?: string): Every;

type Every = {
  YY: number;
  MM: number;
  DD: number;
  wd: number;
  hh: number;
  mm: number;
  ms: number;
};

export type { Every };

export function isEventDay(every: Every, date?: Date): boolean;
export function nextEvent(every: Every, date?: Date): number;

// Submodule: error

export interface ErrorOptions {
  code?: number | string;
  cause?: Error;
  name?: string;
}

export class Error extends global.Error {
  constructor(message: string, options?: number | string | ErrorOptions);
  message: string;
  stack: string;
  code?: number | string;
  cause?: Error;
  name: string;
}

type Errors = Record<string, string>;

export class DomainError extends Error {
  constructor(code?: string, options?: number | string | ErrorOptions);
  message: string;
  stack: string;
  code?: number | string;
  cause?: Error;
  toError(errors: Errors): Error;
}

export function isError(instance: object): boolean;

// Submodule: log

export function errorToLog(value: unknown): string;

// Submodule: file system

export function exists(path: string): Promise<boolean>;
export function directoryExists(path: string): Promise<boolean>;
export function fileExists(path: string): Promise<boolean>;
export function ensureDirectory(path: string): Promise<boolean>;
export function parsePath(relPath: string): Strings;

// Submodule: http

export interface StreamRange {
  start?: number;
  end?: number;
  tail?: number;
}

export function parseHost(host?: string): string;
export function parseParams(params: string): Cookies;
export function parseCookies(cookie: string): Headers;
export function parseRange(range: string): StreamRange;

export interface ResolvedRange {
  start: number;
  end: number;
}

export function resolveRange(
  range: StreamRange,
  size: number,
): ResolvedRange | null;

// Submodule: network

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
type Body = ArrayBuffer | Buffer | string;

export type ApiOptions = {
  method?: HttpMethod;
  headers?: object;
  body?: Body;
};

export function receiveBody(
  stream: IncomingMessage,
  limit?: number,
): Promise<Buffer>;
export function ipToInt(ip?: string): number;
export function intToIp(int: number): string;
export function ipToBytes(ip: unknown): Uint8Array | null;
export function bytesToIp(bytes: Uint8Array): string;
export function isLoopback(host: unknown): boolean;
export function ipNetwork(ip: string): string;
export function ipNetwork(ip: string | undefined): string | undefined;
export function httpApiCall(url: string, options: ApiOptions): Promise<object>;

// Submodule: objects

type Namespaces = Array<Dictionary>;

export function makePrivate(instance: object): object;
export function protect(allowMixins: Strings, ...namespaces: Namespaces): void;
export function jsonParse(data?: Buffer | string | null): unknown;
export function isHashObject(o: string | number | boolean | object): boolean;
export function isPlainObject(value: unknown): value is Record<string, unknown>;
export function hasExactKeys(
  value: unknown,
  names: ReadonlyArray<string>,
): boolean;
type Primitive = string | number | bigint | boolean | symbol | null | undefined;
type NotFrozen =
  | Function
  | ArrayBufferView
  | Date
  | ReadonlyMap<unknown, unknown>
  | ReadonlySet<unknown>;
// Primitives go first: a branded string also extends object
export type DeepReadonly<T> = T extends Primitive | NotFrozen
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
// For data: follows enumerable properties with string keys and calls accessors.
// What is under symbol keys and non-enumerable properties is not frozen
export function deepFreeze<T>(value: T): DeepReadonly<T>;
export function flatObject(source: Dictionary, fields?: Strings): Dictionary;
export function unflatObject(source: Dictionary, fields: Strings): Dictionary;
export function getSignature(method: Function): Strings;
export function namespaceByPath(
  namespace: Dictionary,
  path: string,
): Dictionary | null;
export function serializeArguments(fields: Strings, args: Dictionary): string;
export function firstKey(obj: Dictionary): string | undefined;
export function isInstanceOf(obj: unknown, constrName: string): boolean;

// Submodule: pool

export interface PoolOptions {
  timeout?: number;
  maxPending?: number;
}

export class Lease<T = unknown> {
  constructor(resource: T, release: () => void);
  readonly resource: T;
  release(): void;
}

export class Pool<T = unknown> {
  constructor(options?: PoolOptions);
  readonly pending: number;
  next(): T | null;
  add(resource: T): void;
  remove(resource: T): boolean;
  capture(signal?: AbortSignal): Lease<T> | Promise<Lease<T>> | null;
  cancelPending(reason?: unknown): void;
  release(lease: Lease<T>): void;
  isFree(resource: T): boolean;
  run<R>(fn: (resource: T) => R, signal?: AbortSignal): Promise<Awaited<R>>;
}

// Submodule: result

export class Result<T = unknown, E = unknown> {
  constructor(value?: T | null, error?: E | null);
  static ok<T = unknown>(value?: T | null): Result<T>;
  static fail<E = unknown>(error: E): Result<never, E>;
  static from<T = unknown>(fn: () => T): Result<T>;
  static fromAsync<T = unknown>(fn: () => Promise<T>): Promise<Result<T>>;
  readonly value: T | null;
  readonly error: E | null;
  readonly ok: boolean;
  match<U>(handlers: { ok: (value: T) => U; fail: (error: E) => U }): U;
  unwrap(defaultValue?: T): T;
  map<U = unknown>(fn: (value: T) => U): Result<U, E>;
  [Symbol.toPrimitive](hint: 'number' | 'string' | 'default'): boolean;
}

// Submodule: array

export function sample<T>(
  array: readonly T[],
  random?: () => number,
): T | undefined;
export function shuffle<T>(array: T[], random?: () => number): T[];
export function projection<T extends object, K extends string>(
  source: T,
  fields: readonly K[],
): Pick<T, K & keyof T>;
export function partitionPoint<T>(
  list: ArrayLike<T>,
  isBefore: (item: T) => unknown,
): number;
export function chunksOf<T>(list: readonly T[], size: number): T[][];

// Submodule: bounded

export function trimOldest<K, V>(
  collection: Map<K, V>,
  capacity: number,
  onEvict?: (key: K, value: V) => void,
): void;
export function trimOldest<T>(
  collection: Set<T>,
  capacity: number,
  onEvict?: (value: T, same: T) => void,
): void;
export function trimOldest<K, V>(
  collection: Map<K, V> | Set<K>,
  capacity: number,
  onEvict?: (key: K, value: K | V) => void,
): void;
export function remember<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  capacity: number,
  onEvict?: (key: K, value: V) => void,
): V;

// Submodule: numbers

// The optional tag keeps `number` in the false branch: a number can be out
// of range
export function isIntegerInRange(
  value: unknown,
  min?: number,
  max?: number,
): value is number & { readonly __integer?: never };

// Submodule: semaphore

export interface SemaphoreOptions {
  concurrency: number;
  size?: number;
  timeout?: number;
}

export class Semaphore {
  constructor(options: SemaphoreOptions);
  readonly concurrency: number;
  readonly counter: number;
  readonly timeout: number;
  readonly size: number;
  readonly empty: boolean;
  readonly pending: number;
  take(signal?: AbortSignal): Promise<void> | null;
  enter(signal?: AbortSignal): Promise<void>;
  cancelPending(reason?: unknown): void;
  leave(): void;
  run<R>(fn: () => R, signal?: AbortSignal): Promise<Awaited<R>>;
}

export type KeyedSemaphoreEntry = Pick<
  Semaphore,
  'concurrency' | 'size' | 'timeout' | 'counter' | 'pending' | 'empty'
>;

export class KeyedSemaphore<K = unknown> {
  constructor(options?: SemaphoreOptions);
  readonly count: number;
  get(key: K): KeyedSemaphoreEntry | undefined;
  take(
    key: K,
    signal?: AbortSignal,
    options?: SemaphoreOptions,
  ): Promise<void> | null;
  enter(
    key: K,
    signal?: AbortSignal,
    options?: SemaphoreOptions,
  ): Promise<void>;
  cancelPending(reason?: unknown): void;
  leave(key: K): void;
  run<R>(
    key: K,
    fn: () => R,
    signal?: AbortSignal,
    options?: SemaphoreOptions,
  ): Promise<Awaited<R>>;
}

// Submodule: token bucket

export interface TokenBucketOptions {
  rate: number;
  capacity?: number;
  now?: number;
}

export class TokenBucket {
  constructor(options: TokenBucketOptions);
  readonly tokens: number;
  take(cost?: number, now?: number): boolean;
}

// Submodule: strings

export function replace(str: string, substr: string, newstr: string): string;
export function between(s: string, prefix: string, suffix: string): string;
export function split(s: string, separator: string): [string, string];
export function isFirstUpper(s: string): boolean;
export function isFirstLower(s: string): boolean;
export function isFirstLetter(s: string): boolean;
export function toLowerCamel(s: string): string;
export function toUpperCamel(s: string): string;
export function toLower(s: string): string;
export function toCamel(separator: string): (s: string) => string;
export function spinalToCamel(s: string): string;
export function snakeToCamel(s: string): string;
export function isConstant(s: string): boolean;
export function fileExt(fileName: string): string;
export function trimLines(s: string): string;
export function toLogLine(text: string, limit?: number): string;

// Submodule: units

export function bytesToSize(bytes: number): string;
export function sizeToBytes(size: string): number;

// Submodule: list

export class ListNode<T = unknown> {
  value: T;
  prev: ListNode<T> | null;
  next: ListNode<T> | null;
  constructor(value?: T);
  append(value?: T): ListNode<T>;
  prepend(value?: T): ListNode<T>;
  unlink(): { prev: ListNode<T> | null; next: ListNode<T> | null };
  seek(n?: number): ListNode<T> | null;
  static fromArray<T>(values: ArrayLike<T>): {
    head: ListNode<T> | null;
    tail: ListNode<T> | null;
    size: number;
  };
  static copy<T>(
    node: ListNode<T>,
    count: number,
  ): {
    head: ListNode<T> | null;
    tail: ListNode<T> | null;
    next: ListNode<T> | null;
    size: number;
  };
  static link<T>(left: ListNode<T> | null, right: ListNode<T> | null): void;
  static create<T>(
    value?: T,
    prev?: ListNode<T> | null,
    next?: ListNode<T> | null,
  ): ListNode<T>;
}

export class List<T> {
  readonly size: number;
  constructor();
  static of<T>(...values: Array<T>): List<T>;
  static fromArray<T>(values: Array<T>): List<T>;
  static merge<T>(...lists: Array<List<T>>): List<T>;

  append(...values: Array<T>): void;
  prepend(...values: Array<T>): void;
  insert(index: number, ...values: Array<T>): void;
  delete(index: number, count?: number): void;

  at(index: number): T | undefined;
  set(index: number, value: T): void;

  drop(n: number): void;
  take(n: number): List<T> | null;
  slice(start?: number, end?: number): List<T> | null;

  rotate(n?: number): void;
  swap(i: number, j: number): void;
  move(from: number, to: number): void;
  splitAt(index: number): { before: List<T>; after: List<T> };
  groupBy<K>(getKey: (value: T) => K): Map<K, List<T>>;

  includes(value: T): boolean;
  indexOf(value: T): number;
  lastIndexOf(value: T): number;

  remove(...values: Array<T>): number;
  replace(oldValue: T, newValue?: T): void;

  reverse(): void;
  toReversed(): List<T>;
  sort(compare?: (a: T, b: T) => number): void;
  toSorted(compare?: (a: T, b: T) => number): List<T>;

  map<U>(fn: (value: T, index: number) => U): List<U>;
  flatMap<U>(fn: (value: T) => Iterable<U>): List<U>;
  filter(fn: (value: T, index: number) => unknown): List<T>;
  reduce(fn: (acc: T, value: T, index: number) => T): T;
  reduce<U>(fn: (acc: U, value: T, index: number) => U, initial: U): U;
  some(fn: (value: T, index: number) => unknown): boolean;
  every(fn: (value: T, index: number) => unknown): boolean;
  find(fn: (value: T, index: number) => unknown): T | undefined;
  findIndex(fn: (value: T, index: number) => unknown): number;

  sum(fn?: (value: T) => number): number;
  avg(fn?: (value: T) => number): number;
  min(compare?: (a: T, b: T) => number): T | undefined;
  max(compare?: (a: T, b: T) => number): T | undefined;

  isEmpty(): boolean;
  clear(): void;
  toArray(): Array<T>;
  clone(): List<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

export interface Uncons<T> {
  readonly value: T | undefined;
  readonly tail: ConsList<T>;
}

export class ConsList<T> implements Iterable<T> {
  readonly value: T | undefined;
  readonly tail: ConsList<T>;
  readonly size: number;

  static readonly empty: ConsList<never>;
  static of<T>(...values: Array<T>): ConsList<T>;
  static fromArray<T>(values: Array<T>): ConsList<T>;
  static fromIterable<T>(iterable: Iterable<T>): ConsList<T>;
  static merge<T>(...lists: Array<ConsList<T>>): ConsList<T>;

  isEmpty(): boolean;
  prepend(value: T): ConsList<T>;
  uncons(): Uncons<T>;
  equals(other: ConsList<T>): boolean;
  includes(value: T): boolean;
  member(value: T): ConsList<T>;
  toReversed(): ConsList<T>;
  map<U>(fn: (value: T, index: number) => U): ConsList<U>;
  filter(fn: (value: T, index: number) => unknown): ConsList<T>;
  find(fn: (value: T, index: number) => unknown): T | undefined;
  some(fn: (value: T, index: number) => unknown): boolean;
  every(fn: (value: T, index: number) => unknown): boolean;
  reduce(fn: (acc: T, value: T, index: number) => T): T;
  reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U;
  toArray(): Array<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

export function cons<T>(value: T, tail?: ConsList<T>): ConsList<T>;
export function uncons<T>(list: ConsList<T>): Uncons<T>;

export class CircularBuffer<T> {
  readonly size: number;
  constructor();
  static fromArray<T>(values: Array<T>): CircularBuffer<T>;
  unshift(value: T): void;
  push(value: T): void;
  shift(): T | undefined;
  pop(): T | undefined;
  at(index: number): T | undefined;
  isEmpty(): boolean;
  includes(value: T): boolean;
  every(fn: (value: T, index: number) => unknown): boolean;
  reduce(fn: (acc: T, value: T, index: number) => T): T;
  reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U;
  clear(): void;
  toArray(): Array<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

export class Deque<T> {
  readonly size: number;
  constructor();
  static fromArray<T>(values: Array<T>): Deque<T>;
  unshift(value: T): void;
  push(value: T): void;
  shift(): T | undefined;
  pop(): T | undefined;
  isEmpty(): boolean;
  includes(value: T): boolean;
  every(fn: (value: T, index: number) => unknown): boolean;
  reduce(fn: (acc: T, value: T, index: number) => T): T;
  reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U;
  clear(): void;
  toArray(): Array<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

export class Queue<T> {
  readonly size: number;
  constructor();
  static fromArray<T>(values: Array<T>): Queue<T>;
  enqueue(value: T): void;
  dequeue(): T | undefined;
  peek(): T | undefined;
  isEmpty(): boolean;
  includes(value: T): boolean;
  clear(): void;
  toArray(): Array<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

export interface UnrolledListOptions {
  nodeSize?: number;
  poolSize?: number;
}

export class UnrolledList<T = unknown> implements Iterable<T> {
  readonly size: number;
  constructor(options?: UnrolledListOptions);
  static fromArray<T>(
    values: Array<T>,
    options?: UnrolledListOptions,
  ): UnrolledList<T>;
  enqueue(item: T): void;
  dequeue(): T | undefined;
  peek(): T | undefined;
  isEmpty(): boolean;
  includes(value: T): boolean;
  toArray(): T[];
  [Symbol.iterator](): IterableIterator<T>;
  clear(): void;
}

export class Stack<T> {
  readonly size: number;
  constructor();
  static fromArray<T>(values: Array<T>): Stack<T>;
  push(value: T): void;
  pop(): T | undefined;
  peek(): T | undefined;
  isEmpty(): boolean;
  includes(value: T): boolean;
  every(fn: (value: T, index: number) => unknown): boolean;
  reduce(fn: (acc: T, value: T, index: number) => T): T;
  reduce<U>(fn: (acc: U, value: T, index: number) => U, acc: U): U;
  clear(): void;
  toArray(): Array<T>;
  [Symbol.iterator](): IterableIterator<T>;
}

// Submodule: trie

export class Trie<T = boolean> {
  readonly size: number;
  constructor();
  insert(word: string, value?: T): this;
  delete(word: string): boolean;
  clear(): void;
  isEmpty(): boolean;
  has(word: string): boolean;
  get(word: string): T | undefined;
  complete(prefix: string): Array<string>;
}

// Submodule: collector

type DataKey<T> = Extract<keyof T, string>;
type Validator<T> = (data: T) => void | PromiseLike<void>;

export interface CollectorOptions<T extends object = Dictionary> {
  exact?: boolean;
  defaults?: Partial<T>;
  timeout?: number;
  reassign?: boolean;
  validate?: Validator<T>;
}

export class Collector<
  T extends object = Dictionary,
> implements PromiseLike<T> {
  readonly done: boolean;
  readonly data: Partial<T>;
  readonly keys: DataKey<T>[];
  readonly count: number;
  exact: boolean;
  readonly timeout: number;
  defaults: Partial<T>;
  reassign: boolean;
  validate: Validator<T> | null;
  readonly signal: AbortSignal;
  constructor(
    keys: readonly DataKey<T>[],
    options?: CollectorOptions<NoInfer<T>>,
  );
  set<K extends DataKey<T>>(key: K, value: T[K]): void;
  wait<K extends DataKey<T>>(key: K, promise: PromiseLike<T[K]>): void;
  wait<K extends DataKey<T>, Args extends unknown[]>(
    key: K,
    fn: (...args: Args) => PromiseLike<T[K]>,
    ...args: Args
  ): void;
  take<K extends DataKey<T>, Args extends unknown[]>(
    key: K,
    fn: (...args: [...Args, (error: unknown, value: T[K]) => void]) => void,
    ...args: Args
  ): void;
  collect(sources: { [K in keyof T]?: PromiseLike<T[K]> }): void;
  fail(error: unknown): void;
  abort(reason?: unknown): void;
  then<R = T, E = never>(
    onFulfilled?: ((value: T) => R | PromiseLike<R>) | null,
    onRejected?: ((reason: unknown) => E | PromiseLike<E>) | null,
  ): Promise<R | E>;
}

export function collect<T extends object = Dictionary>(
  keys: readonly DataKey<T>[],
  options?: CollectorOptions<NoInfer<T>>,
): Collector<T>;

// Submodule: Events

type Listener<T> = (data: T) => void;

interface EventIterator<T> extends AsyncIterableIterator<T> {
  return(): Promise<IteratorResult<T>>;
  throw(error?: unknown): Promise<IteratorResult<T>>;
}

interface EventIterable<T> extends AsyncIterable<T> {
  [Symbol.asyncIterator](): EventIterator<T>;
}

export class Emitter<Events extends object = Record<PropertyKey, unknown>> {
  constructor(options?: { maxListeners?: number });

  emit<K extends keyof Events>(
    eventName: K,
    ...args: undefined extends Events[K]
      ? [data?: Events[K]]
      : [data: Events[K]]
  ): Promise<void>;
  on<K extends keyof Events>(eventName: K, listener: Listener<Events[K]>): void;
  once<K extends keyof Events>(
    eventName: K,
    listener: Listener<Events[K]>,
  ): void;
  off<K extends keyof Events>(
    eventName: K,
    listener?: Listener<Events[K]>,
  ): void;

  toPromise<K extends keyof Events>(
    eventName: K,
    signal?: AbortSignal,
  ): Promise<Events[K]>;
  toAsyncIterable<K extends keyof Events>(
    eventName: K,
    signal?: AbortSignal,
  ): EventIterable<Events[K]>;

  clear(eventName?: keyof Events): void;
  listeners<K extends keyof Events>(eventName: K): Listener<Events[K]>[];
  listenerCount(eventName: keyof Events): number;
  eventNames(): (keyof Events)[];
}

// Submodule: struct

type FieldType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'function'
  | 'symbol'
  | 'bigint'
  | 'object'
  | 'array'
  | 'unknown'
  | 'ref';

export type StructSchema<T extends Dictionary> = {
  readonly [K in keyof T]: FieldType;
};

export interface StructInstance<T extends Dictionary> {
  update(updates: Partial<T>): this;
  fork(updates?: Partial<T>): this;
  branch(updates?: Partial<T>): this;
  toObject(): T;
}

export type StructRecord<T extends Dictionary> = T & StructInstance<T>;

export interface StructClass<T extends Dictionary> {
  new (data?: Partial<T>): StructRecord<T>;
  readonly fields: Array<keyof T>;
  readonly schema: StructSchema<T>;
  readonly mutable: boolean;
  create(data?: Partial<T>): StructRecord<T>;
}

type StructFactory = <T extends Dictionary>(
  className: string,
  defaults: T,
) => StructClass<T>;

export class Struct {
  static immutable: StructFactory;
  static mutable: StructFactory;
}
