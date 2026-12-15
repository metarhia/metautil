import { collect, Emitter, List, throttle, timeoutify, UnrolledList } from '..';

const result: Promise<string> = timeoutify(Promise.resolve('ok'), 100);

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
const control = throttle((value: string) => ee.emit('name', value), 10);
control.fn('ok');

const values = UnrolledList.fromArray([1, 2, 3]);
const list = List.of(...values);
const total: number = list.reduce((acc, n) => acc + n);
const smallest: number | undefined = list.min();

// @ts-expect-error the payload is required
ee.emit('name');
// @ts-expect-error the wrapper keeps the original argument types
control.fn(42);
// @ts-expect-error the collector expects a name
dc.set('name', false);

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
