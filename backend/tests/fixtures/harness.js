'use strict';

const redis = require('../../src/config/redis');
const db = require('../../src/config/db');
const github = require('../../src/services/github.service');
const queues = require('../../src/queues');
const workers = require('../../src/workers');
const repoService = require('../../src/services/repo.service');

/** Fresh db, cache and running in-memory workers for each test. */
function useApp() {
  const originalFetch = globalThis.fetch;
  beforeEach(async () => {
    db.reset();
    github.resetForTests();
    await redis.connect();
    await redis.getRedis().flushall();
    await workers.start();
  });
  afterEach(async () => {
    await queues.close();
    globalThis.fetch = originalFetch;
  });
  afterAll(async () => {
    await redis.close();
    db.close();
  });
}

async function waitFor(check, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
}

const addRepo = () => repoService.createRepo({ owner: 'acme', name: 'widgets' });

module.exports = { useApp, waitFor, addRepo };
