'use strict';

const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const { getRedis, isEnabled } = require('../config/redis');
const env = require('../config/env');

function buildStore(bucket) {
  // In tests we use ioredis-mock which implements the same command surface.
  const client = getRedis();
  const store = new RedisStore({
    sendCommand: (...args) => client.call(...args),
    prefix: `acr:ratelimit:${bucket}:`,
  });
  // The store loads its scripts on construction and reloads them on failure, so
  // a Redis that is down at startup is not an unhandled rejection.
  store.incrementScriptSha.catch(() => {});
  store.getScriptSha.catch(() => {});
  return store;
}

function createLimiter({
  bucket = 'global',
  windowMs = 60_000,
  max = 60,
  message = 'Too many requests',
  skip,
} = {}) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: env.NODE_ENV === 'test' || !isEnabled() ? undefined : buildStore(bucket),
    passOnStoreError: true, // a Redis outage must not take the API down
    ...(skip ? { skip } : {}),
    message: { error: { code: 'RATE_LIMITED', message } },
  });
}

module.exports = { createLimiter };
