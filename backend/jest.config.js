/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  clearMocks: true,
  restoreMocks: true,
  setupFiles: ['<rootDir>/tests/setup/env.js'],
  moduleNameMapper: {
    '^ioredis$': '<rootDir>/tests/setup/redis-mock.js',
  },
  verbose: false,
};
