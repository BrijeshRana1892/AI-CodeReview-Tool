'use strict';

// Standalone worker: run with RUN_WORKERS=false on the API to scale separately.
// Needs Redis, and the same SQLite file as the API.

const env = require('./config/env');
const logger = require('./config/logger');
const redis = require('./config/redis');
const db = require('./config/db');
const queues = require('./queues');
const workers = require('./workers');

async function main() {
  if (env.QUEUE_DRIVER !== 'bullmq') {
    throw new Error('A standalone worker requires Redis (QUEUE_DRIVER=bullmq)');
  }
  await redis.connect();
  db.initSchema();
  await workers.start();
  logger.info('worker started');

  const shutdown = async () => {
    // BullMQ waits indefinitely when Redis is unreachable; never hang on exit.
    setTimeout(() => process.exit(1), 8000).unref();
    await queues.close(); // waits for active jobs
    await redis.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'worker startup failed');
  process.exit(1);
});
