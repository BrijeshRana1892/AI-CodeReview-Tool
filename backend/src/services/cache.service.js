'use strict';

const { getRedis, isEnabled } = require('../config/redis');
const logger = require('../config/logger');

const metrics = { hits: 0, misses: 0, errors: 0 };

async function getJSON(key) {
  if (!isEnabled()) return null;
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
  if (!isEnabled()) return;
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
  if (!isEnabled()) return;
  try {
    await getRedis().del(key);
  } catch (err) {
    metrics.errors += 1;
    logger.warn({ err, key }, 'cache del failed');
  }
}

// Atomically claim a key. True when this caller is first. Without Redis every
// caller is "first"; callers needing a hard guarantee must also check the DB.
async function claim(key, ttlSeconds) {
  if (!isEnabled()) return true;
  try {
    return (await getRedis().set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  } catch (err) {
    metrics.errors += 1;
    logger.warn({ err, key }, 'cache claim failed');
    return true;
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

module.exports = { getJSON, setJSON, del, claim, getOrSet, getMetrics, resetMetrics };
