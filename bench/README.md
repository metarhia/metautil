# Benchmarks

`npm run bench` measures the current build. It does not compare two builds
and it does not fail on a time limit. Pass `--expose-gc` when a retained-heap
column is required:

```sh
node --expose-gc bench/run.js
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

Do not mix `npm run bench` with `npm test`. A correctness fix is not rejected
only because it does extra necessary work. Change runtime code for speed only
when the same machine, Node binary, and workload show a clear gain.
