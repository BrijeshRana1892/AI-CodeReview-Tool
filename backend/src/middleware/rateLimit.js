'use strict';

const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const { getRedis } = require('../config/redis');
const env = require('../config/env');

function buildStore() {
  // In tests we use ioredis-mock which implements the same command surface.
  const client = getRedis();
  return new RedisStore({
    sendCommand: (...args) => client.call(...args),
    prefix: 'acr:ratelimit:',
  });
}

function createLimiter({ windowMs = 60_000, max = 60, message = 'Too many requests' } = {}) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: env.NODE_ENV === 'test' ? undefined : buildStore(),
    message: { error: { code: 'RATE_LIMITED', message } },
  });
}

module.exports = { createLimiter };
