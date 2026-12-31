const os = require('node:os');
const path = require('node:path');
const { defineConfig } = require('@playwright/test');

// Self-contained: fake GitHub, mock AI, sqlite vectors, no Redis, no API keys.
const GITHUB = 3199;
const API = 3101;
const WEB = 5273;

module.exports = defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB}`,
    trace: 'retain-on-failure',
    channel: process.env.PW_CHANNEL || undefined,
  },
  webServer: [
    {
      command: 'node e2e/fake-github.cjs',
      url: `http://127.0.0.1:${GITHUB}/__posted`,
      env: { FAKE_GITHUB_PORT: String(GITHUB) },
    },
    {
      command: 'node backend/src/index.js',
      url: `http://127.0.0.1:${API}/api/health`,
      env: {
        NODE_ENV: 'development',
        LOG_LEVEL: 'warn',
        PORT: String(API),
        CORS_ORIGIN: `http://localhost:${WEB}`,
        SQLITE_PATH: path.join(os.tmpdir(), `acr-e2e-${Date.now()}.sqlite`),
        REDIS_URL: '',
        QUEUE_DRIVER: 'memory',
        VECTOR_STORE: 'sqlite',
        AI_PROVIDER: 'mock',
        GITHUB_API_BASE: `http://127.0.0.1:${GITHUB}`,
        GITHUB_TOKEN: 'e2e',
        GITHUB_WEBHOOK_SECRET: 'e2e-secret',
      },
    },
    {
      command: `npm run dev -w frontend -- --port ${WEB} --strictPort`,
      url: `http://localhost:${WEB}`,
      env: { VITE_API_URL: `http://127.0.0.1:${API}` },
    },
  ],
});
