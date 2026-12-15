# Benchmarks

`npm run bench` measures the current build manually. Pass `--expose-gc` to
measure retained heap and optional substrings to select cases.

```sh
node --expose-gc bench/run.js
npm run bench -- semaphore pool
```

For a pre-release comparison, point the runner at a local checkout of
Metautil with Lease support (e.g. ff795f0) and optionally the Impress queue.
The same runner measures each available operation. Only the timed queue
workloads apply to Impress because it rejects waits with a zero timeout.

```sh
METAUTIL_BASELINE=/path/to/metautil-baseline \
IMPRESS_QUEUE=/path/to/impress/lib/queue.js \
node --expose-gc bench/run.js semaphore pool impress
```

Each case warms up 3 times and records 7 rounds. The table reports the median
ops/s, median ns/op, p95 round time in milliseconds, and retained heap bytes
after an optional GC. Figures below are an example of the layout, not a
release baseline.

```text
sha: example
node: v22.0.0
platform: linux
cpu: Example CPU
flags: (none)
gc: unavailable
warmup: 3
rounds: 7

name    ops/s    ns/op    p95 ms    retained bytes
queue.push-pop    1000000    10.0    12.000    n/a
sink: 1
```

Workloads use fixed sizes: event fanout 0/1/5, iterator bursts, collector
key counts 1/8/64, semaphore acquire/release, pool capture sizes, 1e6
structure operations, `List` append/prepend, index operations on a
1000-node list, and `map`/`filter`/`flatMap`/`toReversed` over 1e5 nodes,
and `Struct.branch` reads at depths 1/8/32/128.
`Struct.branch` keeps the parent chain, so deeper reads walk more prototypes
and retain the parents until the chain is dropped.

`semaphore.queue-64` and `semaphore.queue-16384` report the cost per
handoff. Each sample transfers one slot through 65,536 queued requests
in batches of 64 or 16,384. Both include the cost of enqueueing.
The `timed` variants arm and clear a timer per waiter. Pool workloads
transfer exclusive leases. The cancellation and expiry cases settle
4,096 requests each. Expiry includes the 1 ms timer delay. Heap deltas
use an extra run with GC before and after, keeping the drained queue
alive. Small or negative values can reflect GC noise.

Do not mix `npm run bench` with `npm test`. A correctness fix is not rejected
only because it does extra necessary work. Change runtime code for speed only
when the same machine, Node binary, and workload show a clear gain.
