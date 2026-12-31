/**
 * Tests that need a real Redis: TEST_REDIS_URL=redis://127.0.0.1:6379/9 npm run test:redis
 * Kept apart because the main config replaces ioredis with an in-memory mock.
 * @type {import('jest').Config}
 */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/redis/**/*.redis.js'],
  setupFiles: ['<rootDir>/tests/setup/env.js'],
};
