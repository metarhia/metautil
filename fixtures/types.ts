import { Socket } from 'node:net';
import {
  anySignal,
  base64urlToBytes,
  bytesToBase64url,
  bytesToHex,
  bytesToIp,
  chunksOf,
  collect,
  deepFreeze,
  concatBytes,
  Emitter,
  errorToLog,
  hasExactKeys,
  hexToBytes,
  ipNetwork,
  ipToBytes,
  isIntegerInRange,
  isLoopback,
  isPlainObject,
  KeyedSemaphore,
  List,
  parseRange,
  partitionPoint,
  Pool,
  remember,
  resolveRange,
  Semaphore,
  throttle,
  timeoutify,
  toBytes,
  toLogLine,
  TokenBucket,
  trimOldest,
  UnrolledList,
  until,
  untilAborted,
} from '..';

const pool = new Pool<{ name: string }>({ maxPending: 10 });
const resource = { name: 'primary' };
pool.add(resource);
const name: Promise<string> = pool.run(async (resource) => resource.name);
const semaphore = new Semaphore({ concurrency: 1 });
const result: Promise<string> = semaphore.run(() => timeoutify(name, 100));
const ac = new AbortController();
pool.capture(ac.signal);
semaphore.enter(ac.signal);
const wait: Promise<void> | null = semaphore.take(ac.signal);
semaphore.cancelPending(ac.signal.reason);
pool.cancelPending();
const removed: boolean = pool.remove(resource);
const keyed = new KeyedSemaphore<string>({ concurrency: 1, size: 10 });
const serial: Promise<number> = keyed.run('chat', async () => 1, ac.signal);
const keyedWait: Promise<void> | null = keyed.take('chat', ac.signal);
const keyedBusy: boolean = keyed.get('chat')?.counter === 0;
const tracked: number = keyed.count;
keyed.cancelPending(ac.signal.reason);
// @ts-expect-error keys have the declared type
keyed.leave(1);
// @ts-expect-error the semaphore of a key is for inspection only
keyed.get('chat')?.leave();
const queues = new KeyedSemaphore<string>();
const perKey = { concurrency: 2, size: 5, timeout: 1000 };
const queued: Promise<void> | null = queues.take('unit', ac.signal, perKey);
queues.enter('unit/method', undefined, { concurrency: 1 });
const shared: Promise<number> = queues.run('unit', () => 1, undefined, perKey);
const inForce: number | undefined = queues.get('unit')?.concurrency;
// @ts-expect-error the options of a key need a concurrency
queues.take('unit', ac.signal, { size: 5 });
const bucket = new TokenBucket({ rate: 10, capacity: 20 });
const allowed: boolean = bucket.take() && bucket.take(2, Date.now());
const available: number = bucket.tokens;
// @ts-expect-error the rate is required
new TokenBucket({ capacity: 20 });
// @ts-expect-error the level changes only through take
bucket.tokens = 20;
// @ts-expect-error only leases may be released
pool.release(resource);

const dc = collect<{ count: number; name: string }>(['count', 'name'], {
  async validate(data) {
    data.name.toLowerCase();
  },
});
dc.wait('name', result);
dc.wait('count', async (value: number) => value, 1);
const count: Promise<number> = dc.then((data) => data.count);
const untyped = collect(['a', 'b']);
untyped.wait('a', result);
untyped.collect({ b: dc });

const ee = new Emitter<{ name: string; ready: void }>();
ee.on('name', (value) => value.toLowerCase());
ee.emit('ready');
const event: Promise<string> = ee.toPromise('name');
const names: AsyncIterable<string> = ee.toAsyncIterable('name');
const ready: Promise<void> = ee.toPromise('ready', ac.signal);
const stream: AsyncIterable<string> = ee.toAsyncIterable('name', ac.signal);
const lookup = (): Promise<{ id: number } | null> => Promise.resolve(null);
const row: Promise<{ id: number }> = until(lookup, 1000, { interval: 5 });
const flag: Promise<true> = until(() => ee.listenerCount('name') > 0, 1000);
const polled: Promise<string> = until(() => '', 0, { signal: ac.signal });
const guarded: Promise<string> = untilAborted(name, ac.signal);
const plain: Promise<number> = untilAborted(1, null);
const either: AbortSignal | undefined = anySignal(ac.signal, null, undefined);
const guardedByEither: Promise<string> = untilAborted(name, either);
const control = throttle((value: string) => ee.emit('name', value), 10);
control.fn('ok');

const values = UnrolledList.fromArray([1, 2, 3]);
const list = List.of(...values);
const total: number = list.reduce((acc, n) => acc + n);
const smallest: number | undefined = list.min();

const sorted = [1, 3, 3, 7];
const lower: number = partitionPoint(sorted, (item) => item < 3);
const bytes = new Uint8Array([1, 2, 3]);
const upper: number = partitionPoint(bytes, (byte) => byte <= 2);
const frozen: readonly string[] = ['a', 'b', 'c'];
const pages: string[][] = chunksOf(frozen, 2);
const cache = new Map<string, number>();
const cached: number = remember(cache, 'a', 1, 100);
trimOldest(cache, 10);
trimOldest(new Set<string>(), Infinity);
trimOldest(cache, 10, (key: string, value: number) => void [key, value]);
trimOldest(new Set<string>(), 10, (id: string) => void id);
remember(cache, 'a', 1, 100, (key, value) => void value.toFixed(key.length));
const trimAny = (collection: Map<string, number> | Set<string>) => {
  trimOldest(collection, 10);
  trimOldest(collection, 10, (key) => void key.length);
};
void trimAny;
const input: unknown = JSON.parse('8000');
if (isIntegerInRange(input, 1, 65535)) {
  const port: number = input;
  void port;
}
const natural: boolean = isIntegerInRange(input);
const checkPort = (port: number): number => {
  if (!isIntegerInRange(port, 1, 65535)) throw new Error(port.toFixed(0));
  return port;
};
void checkPort;
const readCount = (value: string | number) => {
  if (isIntegerInRange(value, 0, 100)) return value.toFixed(0);
  // @ts-expect-error a number out of range is still a number
  return value.trim();
};
void readCount;

// @ts-expect-error the deadline is required
until(lookup);
// @ts-expect-error the interval belongs to the options
until(lookup, 1000, 5);
// @ts-expect-error a duration is not a signal
untilAborted(name, 1000);
// @ts-expect-error a controller is not a signal
anySignal(ac);
// @ts-expect-error the result may be undefined
const required: AbortSignal = anySignal(ac.signal);
const decoded: Uint8Array | null = hexToBytes('00ff');
const hex: string = bytesToHex(decoded ?? new Uint8Array(0));

const key: Uint8Array | null = base64urlToBytes('-_8');
const text: string = bytesToBase64url(key ?? new Uint8Array(0));
// @ts-expect-error the decoder may return null
const unchecked: Uint8Array = base64urlToBytes(text);

const joined: Uint8Array = concatBytes(new Uint8Array(1), Buffer.from('a'));
// @ts-expect-error parts are passed as separate arguments
concatBytes([joined, joined]);

const view: Uint8Array | null = toBytes(new DataView(new ArrayBuffer(2)));
// @ts-expect-error anything but binary data gives null
bytesToHex(toBytes('text'));

// @ts-expect-error hex text is decoded with hexToBytes first
bytesToHex(hex);
// @ts-expect-error the payload is required
ee.emit('name');
// @ts-expect-error the wrapper keeps the original argument types
control.fn(42);
// @ts-expect-error the collector expects a name
dc.set('name', false);
// @ts-expect-error pool resources must have a name
pool.add(1);

const withDefaults = collect(['a', 'b'], { defaults: { a: 1 } });
withDefaults.set('b', 2);
const inferred = collect(['user'], {
  validate(data) {
    void data.user;
  },
});
inferred.take(
  'user',
  (id: number, cb: (err: Error | null, value: string) => void) => {
    cb(null, String(id));
  },
  5,
);
// @ts-expect-error the predicate receives a list item
partitionPoint(sorted, (item: string) => item < 'a');
// @ts-expect-error only arrays are split into chunks
chunksOf(bytes, 2);
// @ts-expect-error the chunk size is a number
chunksOf(sorted, '2');
// @ts-expect-error the value must match the map
remember(cache, 'b', 'text', 100);
// @ts-expect-error only a Map or a Set is trimmed
trimOldest(sorted, 10);
// @ts-expect-error the capacity is required
remember(cache, 'c', 3);
// @ts-expect-error the callback gets the key and the value of the map
trimOldest(cache, 10, (key: number) => void key);
// @ts-expect-error the bounds are numbers
isIntegerInRange(input, '1');

const parsed: unknown = JSON.parse('{"count":1}');
if (isPlainObject(parsed)) {
  const field: unknown = parsed.count;
  void field;
}
// @ts-expect-error fields of unknown input are not readable before the check
void parsed.count;

const PACKET_FIELDS = ['type', 'id'] as const;
const exact: boolean = hasExactKeys(parsed, PACKET_FIELDS);
void exact;
// @ts-expect-error field names are strings
hasExactKeys(parsed, [1, 2]);

const settings = deepFreeze({ limits: { size: 1 }, tags: ['a'] });
const limit: number = settings.limits.size;
const tag: string = settings.tags[0];
void limit;
void tag;
class Model {
  #id = 1;
  get id() {
    return this.#id;
  }
}
type UserId = string & { readonly __brand: 'UserId' };
const registry = deepFreeze({ Model, id: 'u1' as UserId, at: new Date() });
const modelId: number = new registry.Model().id;
const userId: UserId = registry.id;
const userIdText: string = registry.id;
const createdAt: Date = registry.at;
void [modelId, userId, userIdText, createdAt];
// @ts-expect-error a nested field is read-only
settings.limits.size = 2;
// @ts-expect-error a nested array is read-only
settings.tags.push('b');

const ipBytes: Uint8Array | null = ipToBytes('::FFFF:192.0.2.1');
const ipText: string = ipBytes ? bytesToIp(ipBytes) : '';
// @ts-expect-error an address is converted from bytes, not from text
bytesToIp(ipText);

const isLocal: boolean = isLoopback(new URL('http://[::1]:8000/').hostname);
// @ts-expect-error a host is required
isLoopback();

const limits = new Map<string, number>();
limits.set(ipNetwork('2001:db8:1:2::1'), 1);
const peer: string | undefined = ipNetwork(new Socket().remoteAddress);
void peer;
// @ts-expect-error the address is a string
ipNetwork(ipBytes);

const part = resolveRange(parseRange('bytes=0-99'), 1000);
const partLength: number = part ? part.end - part.start + 1 : 0;
void partLength;
// @ts-expect-error the range is parsed first
resolveRange('bytes=0-99', 1000);
// @ts-expect-error the size is required
resolveRange({ start: 0 });

const logLines: string[] = [toLogLine('text'), toLogLine('text', 1000)];
logLines.push(errorToLog(new Error('text')), errorToLog(null));
// @ts-expect-error only text has a line
toLogLine(1);
