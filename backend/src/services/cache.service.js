'use strict';

const { getRedis } = require('../config/redis');
const logger = require('../config/logger');

const metrics = { hits: 0, misses: 0, errors: 0 };

async function getJSON(key) {
  try {
    const raw = await getRedis().get(key);
    if (raw == null) {
      metrics.misses += 1;
      return null;
    }
    metrics.hits += 1;
    return JSON.parse(raw);
  } catch (err) {
    metrics.errors += 1;
    logger.warn({ err, key }, 'cache get failed');
    return null;
  }
}

async function setJSON(key, value, ttlSeconds) {
  try {
    const raw = JSON.stringify(value);
    if (ttlSeconds && ttlSeconds > 0) {
      await getRedis().set(key, raw, 'EX', ttlSeconds);
    } else {
      await getRedis().set(key, raw);
    }
  } catch (err) {
    metrics.errors += 1;
    logger.warn({ err, key }, 'cache set failed');
  }
}

async function del(key) {
  try {
    await getRedis().del(key);
  } catch (err) {
    metrics.errors += 1;
    logger.warn({ err, key }, 'cache del failed');
  }
}

async function getOrSet(key, ttlSeconds, loader) {
  const cached = await getJSON(key);
  if (cached !== null) return cached;
  const fresh = await loader();
  if (fresh !== undefined && fresh !== null) {
    await setJSON(key, fresh, ttlSeconds);
  }
  return fresh;
}

function getMetrics() {
  const total = metrics.hits + metrics.misses;
  return {
    ...metrics,
    hitRate: total === 0 ? 0 : metrics.hits / total,
  };
}

function resetMetrics() {
  metrics.hits = 0;
  metrics.misses = 0;
  metrics.errors = 0;
}

module.exports = { getJSON, setJSON, del, getOrSet, getMetrics, resetMetrics };
