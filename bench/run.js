'use strict';

const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { Pool, Semaphore } = require('../metautil.js');
const { semaphoreCases } = require('./cases/semaphore.js');
const { poolCases } = require('./cases/pool.js');

const WARMUP = 3;
const ROUNDS = 7;

const cases = [
  ...require('./cases/async.js'),
  ...require('./cases/events.js'),
  ...require('./cases/collector.js'),
  ...semaphoreCases(Semaphore, 'semaphore'),
  ...poolCases(Pool, 'pool'),
  ...require('./cases/structures.js'),
  ...require('./cases/list.js'),
  ...require('./cases/struct.js'),
];

const { METAUTIL_BASELINE, IMPRESS_QUEUE } = process.env;
if (METAUTIL_BASELINE) {
  const previous = require(path.resolve(METAUTIL_BASELINE));
  cases.push(...semaphoreCases(previous.Semaphore, 'baseline.semaphore'));
  cases.push(...poolCases(previous.Pool, 'baseline.pool'));
}
if (IMPRESS_QUEUE) {
  const { Queue } = require(path.resolve(IMPRESS_QUEUE));
  cases.push(...semaphoreCases(Queue, 'impress'));
}

let sink = 0;

const keep = (value) => {
  const extra = typeof value === 'number' ? value : 1;
  sink = (sink + extra) | 0;
};

const median = (values) => {
  const sorted = values.slice().sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)];
};

const percentile = (values, ratio) => {
  const sorted = values.slice().sort((left, right) => left - right);
  const index = Math.ceil(sorted.length * ratio) - 1;
  return sorted[Math.max(0, index)];
};

const revision = () => {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    });
    return sha.trim();
  } catch {
    return 'unknown';
  }
};

const cpuModel = () => {
  const cpus = os.cpus();
  if (cpus.length === 0) return 'unknown';
  return cpus[0].model;
};

const measure = async (item) => {
  for (let i = 0; i < WARMUP; i++) keep(await item.run());
  const samples = [];
  for (let i = 0; i < ROUNDS; i++) {
    const start = performance.now();
    keep(await item.run());
    samples.push(performance.now() - start);
  }
  const elapsed = median(samples);
  const opsPerSec = item.ops / (elapsed / 1000);
  const nsPerOp = (elapsed * 1e6) / item.ops;
  let retained = 'n/a';
  if (item.retain && global.gc) {
    global.gc();
    const before = process.memoryUsage().heapUsed;
    const gate = await item.retain();
    global.gc();
    retained = process.memoryUsage().heapUsed - before;
    keep(gate.pending);
  }
  return {
    name: item.name,
    opsPerSec,
    nsPerOp,
    p95: percentile(samples, 0.95),
    retained,
  };
};

const main = async () => {
  const gc = typeof global.gc === 'function';
  console.log(`sha: ${revision()}`);
  console.log(`node: ${process.version}`);
  console.log(`platform: ${process.platform}`);
  console.log(`cpu: ${cpuModel()}`);
  console.log(`flags: ${process.execArgv.join(' ') || '(none)'}`);
  console.log(`gc: ${gc ? 'exposed' : 'unavailable'}`);
  console.log(`warmup: ${WARMUP}`);
  console.log(`rounds: ${ROUNDS}`);
  console.log('');
  console.log('name\tops/s\tns/op\tp95 ms\tretained bytes');
  const filters = process.argv.slice(2);
  for (const item of cases) {
    if (filters.length && !filters.some((s) => item.name.includes(s))) continue;
    const result = await measure(item);
    const ops = Math.round(result.opsPerSec);
    const ns = result.nsPerOp.toFixed(1);
    const p95 = result.p95.toFixed(3);
    console.log(`${result.name}\t${ops}\t${ns}\t${p95}\t${result.retained}`);
  }
  console.log(`sink: ${sink}`);
};

main();
