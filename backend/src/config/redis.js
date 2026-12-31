'use strict';

const IORedis = require('ioredis');
const env = require('./env');
const logger = require('./logger');

let client;

function isEnabled() {
  return Boolean(env.REDIS_URL);
}

function createClient() {
  const c = new IORedis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    retryStrategy: (times) => Math.min(1000 * 2 ** Math.min(times, 5), 15000),
    reconnectOnError: () => true,
  });
  c.on('error', (err) => logger.warn({ err }, 'redis error'));
  c.on('connect', () => logger.info('redis connected'));
  c.on('end', () => logger.warn('redis connection closed'));
  return c;
}

function getRedis() {
  if (!client) client = createClient();
  return client;
}

async function connect() {
  if (!isEnabled()) return null;
  const c = getRedis();
  if (c.status === 'ready' || c.status === 'connecting') return c;
  try {
    await c.connect();
  } catch (err) {
    logger.warn({ err }, 'redis initial connect failed — will retry in background');
  }
  return c;
}

async function ping() {
  if (!isEnabled()) return 'disabled';
  try {
    const res = await getRedis().ping();
    return res === 'PONG' ? 'ok' : 'down';
  } catch {
    return 'down';
  }
}

async function close() {
  if (client) {
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
    client = undefined;
  }
}

module.exports = { isEnabled, getRedis, connect, ping, close };
