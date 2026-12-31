'use strict';

// One interface over two drivers: BullMQ (Redis) and an in-process queue for
// tests and Redis-less runs. Job ids are unique among live jobs.

const env = require('../config/env');
const logger = require('../config/logger');

const QUEUES = { index: 1, review: 2 }; // name -> worker concurrency
const processors = {};

function onFailed(name, jobId, err) {
  logger.error({ err, queue: name, jobId }, 'job failed');
}

function memoryDriver() {
  const waiting = { index: [], review: [] };
  const active = { index: new Set(), review: new Set() };
  const totals = { completed: 0, failed: 0 };
  let started = false;

  function pump(name) {
    if (!started) return;
    while (waiting[name].length && active[name].size < QUEUES[name]) {
      const job = waiting[name].shift();
      active[name].add(job.id);
      Promise.resolve()
        .then(() => processors[name](job.data))
        .then(
          () => {
            totals.completed += 1;
          },
          (err) => {
            totals.failed += 1;
            onFailed(name, job.id, err);
          },
        )
        .finally(() => {
          active[name].delete(job.id);
          pump(name);
        });
    }
  }

  const isLive = (name, id) => active[name].has(id) || waiting[name].some((j) => j.id === id);

  return {
    start() {
      started = true;
      Object.keys(QUEUES).forEach(pump);
    },
    async add(name, data, id) {
      if (!isLive(name, id)) waiting[name].push({ id, data });
      setImmediate(() => pump(name));
    },
    async isLive(name, id) {
      return isLive(name, id);
    },
    async counts() {
      return Object.fromEntries(
        Object.keys(QUEUES).map((n) => [
          n,
          { waiting: waiting[n].length, active: active[n].size, ...totals },
        ]),
      );
    },
    async close() {
      started = false;
      Object.values(waiting).forEach((list) => list.splice(0));
    },
  };
}

function bullDriver() {
  const { Queue, Worker } = require('bullmq');
  const queues = {};
  const workers = [];
  const queue = (name) => {
    if (!queues[name]) {
      queues[name] = new Queue(`acr-${name}`, {
        // Fail fast when Redis is down instead of hanging the HTTP request.
        connection: { url: env.REDIS_URL, enableOfflineQueue: false, maxRetriesPerRequest: 1 },
      });
      queues[name].on('error', (err) => logger.warn({ err, queue: name }, 'queue error'));
    }
    return queues[name];
  };

  return {
    start() {
      for (const [name, concurrency] of Object.entries(QUEUES)) {
        const worker = new Worker(`acr-${name}`, (job) => processors[name](job.data), {
          connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
          concurrency,
        });
        worker.on('failed', (job, err) => onFailed(name, job?.id, err));
        worker.on('error', (err) => logger.warn({ err, queue: name }, 'worker error'));
        workers.push(worker);
      }
    },
    async add(name, data, id) {
      const q = queue(name);
      await q.waitUntilReady();
      // Results live in SQLite; dropping finished jobs lets an id be reused.
      await q.add(name, data, { jobId: id, removeOnComplete: true, removeOnFail: true });
    },
    async isLive(name, id) {
      const q = queue(name);
      await q.waitUntilReady();
      const state = await q.getJobState(id);
      return !['unknown', 'completed', 'failed'].includes(state);
    },
    async counts() {
      const names = Object.keys(QUEUES);
      const all = await Promise.all(names.map((n) => queue(n).getJobCounts()));
      return Object.fromEntries(names.map((n, i) => [n, all[i]]));
    },
    async close() {
      await Promise.all(workers.splice(0).map((w) => w.close()));
      await Promise.all(Object.values(queues).map((q) => q.close()));
    },
  };
}

let driver;
function getDriver() {
  if (!driver) driver = env.QUEUE_DRIVER === 'bullmq' ? bullDriver() : memoryDriver();
  return driver;
}

module.exports = {
  registerProcessor(name, fn) {
    processors[name] = fn;
  },
  startWorkers: () => getDriver().start(),
  enqueue: (name, data, jobId) => getDriver().add(name, data, jobId),
  isLive: (name, jobId) => getDriver().isLive(name, jobId),
  counts: () => getDriver().counts(),
  async close() {
    if (driver) await driver.close();
    driver = undefined;
  },
};
