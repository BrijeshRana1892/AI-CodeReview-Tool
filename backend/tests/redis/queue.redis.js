'use strict';

if (!process.env.TEST_REDIS_URL) throw new Error('Set TEST_REDIS_URL to run these tests');
process.env.REDIS_URL = process.env.TEST_REDIS_URL;
process.env.QUEUE_DRIVER = 'bullmq';

const queues = require('../../src/queues');
const { waitFor } = require('../fixtures/harness');

describe('bullmq driver', () => {
  const id = (name) => `${name}-${process.pid}-${Date.now()}`;
  const seen = [];
  const gates = {};

  beforeAll(() => {
    queues.registerProcessor('index', async ({ key, fail }) => {
      seen.push(key);
      if (gates[key]) await gates[key].promise;
      if (fail) throw new Error('job failed on purpose');
    });
    queues.registerProcessor('review', async () => {});
    queues.startWorkers();
  });
  afterAll(() => queues.close());

  it('runs a job, ignores duplicates while live, and frees the id afterwards', async () => {
    const jobId = id('dup');
    gates[jobId] = {};
    gates[jobId].promise = new Promise((r) => {
      gates[jobId].open = r;
    });
    await queues.enqueue('index', { key: jobId }, jobId);
    await waitFor(() => seen.includes(jobId));
    expect(await queues.isLive('index', jobId)).toBe(true);
    await queues.enqueue('index', { key: jobId }, jobId);
    gates[jobId].open();
    await waitFor(async () => !(await queues.isLive('index', jobId)));
    expect(seen.filter((k) => k === jobId)).toHaveLength(1);

    delete gates[jobId];
    await queues.enqueue('index', { key: jobId }, jobId);
    await waitFor(() => seen.filter((k) => k === jobId).length === 2);
  });

  it('releases the id of a failed job and keeps working', async () => {
    const jobId = id('fail');
    await queues.enqueue('index', { key: jobId, fail: true }, jobId);
    await waitFor(async () => seen.includes(jobId) && !(await queues.isLive('index', jobId)));
    const next = id('next');
    await queues.enqueue('index', { key: next }, next);
    await waitFor(() => seen.includes(next));
    expect(await queues.counts()).toHaveProperty('review');
  });
});
