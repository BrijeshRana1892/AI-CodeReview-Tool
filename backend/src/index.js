'use strict';

const env = require('./config/env');
const logger = require('./config/logger');
const redis = require('./config/redis');
const db = require('./config/db');
const queues = require('./queues');
const workers = require('./workers');
const { createApp } = require('./app');

async function main() {
  await redis.connect();
  db.initSchema();
  if (env.RUN_WORKERS) await workers.start();
  if (env.AI_PROVIDER === 'mock') {
    logger.warn('AI_PROVIDER=mock: reviews come from offline rules, not an AI model');
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'backend listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'shutting down');
    // BullMQ waits indefinitely when Redis is unreachable; never hang on exit.
    setTimeout(() => process.exit(1), 8000).unref();
    server.close(() => logger.info('http server closed'));
    await queues.close(); // waits for active BullMQ jobs
    await redis.close();
    db.close();
    // Give the logger a tick to flush.
    setTimeout(() => process.exit(0), 50).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandled rejection'));
  process.on('uncaughtException', (err) => logger.error({ err }, 'uncaught exception'));
}

main().catch((err) => {
  logger.error({ err }, 'startup failed');
  process.exit(1);
});
