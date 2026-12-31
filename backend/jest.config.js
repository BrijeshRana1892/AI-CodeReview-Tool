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
  collectCoverageFrom: ['src/services/**/*.js'],
  coverageThreshold: { global: { lines: 80, statements: 80 } },
  verbose: false,
};
