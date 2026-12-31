'use strict';

const path = require('node:path');
const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const bool = (fallback) =>
  z
    .enum(['true', 'false'])
    .default(fallback ? 'true' : 'false')
    .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  // Empty string = run without Redis (no cache, in-memory queue).
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  SQLITE_PATH: z.string().default('./data/acr.sqlite'),
  GITHUB_API_BASE: z.string().default('https://api.github.com'),

  GITHUB_TOKEN: z.string().optional().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().optional().default(''),

  // 'mock' = offline heuristic reviewer. Never selected implicitly.
  AI_PROVIDER: z.enum(['openai', 'mock']).default('openai'),
  // auto = pinecone when PINECONE_API_KEY is set, else local sqlite.
  VECTOR_STORE: z.enum(['auto', 'pinecone', 'sqlite']).default('auto'),
  // auto = bullmq when REDIS_URL is set, else in-memory.
  QUEUE_DRIVER: z.enum(['auto', 'bullmq', 'memory']).default('auto'),
  RUN_WORKERS: bool(true),
  MAX_REVIEW_FILES: z.coerce.number().int().min(1).default(25),
  MAX_INDEX_FILES: z.coerce.number().int().min(1).default(500),
  PUBLIC_URL: z.string().default(''),

  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_CHAT_MODEL: z.string().default('gpt-4o-mini'),
  OPENAI_CHAT_MODEL_LARGE: z.string().default('gpt-4o'),
  OPENAI_EMBED_MODEL: z.string().default('text-embedding-3-small'),

  PINECONE_API_KEY: z.string().optional().default(''),
  PINECONE_INDEX: z.string().default('acr-code-index'),
  PINECONE_CLOUD: z.string().default('aws'),
  PINECONE_REGION: z.string().default('us-east-1'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail loud on startup.
  // eslint-disable-next-line no-console
  console.error('[env] invalid configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

const data = parsed.data;
if (data.VECTOR_STORE === 'auto') {
  data.VECTOR_STORE = data.PINECONE_API_KEY ? 'pinecone' : 'sqlite';
}
if (data.QUEUE_DRIVER === 'auto') data.QUEUE_DRIVER = data.REDIS_URL ? 'bullmq' : 'memory';
if (data.QUEUE_DRIVER === 'bullmq' && !data.REDIS_URL) {
  throw new Error('QUEUE_DRIVER=bullmq requires REDIS_URL');
}

module.exports = Object.freeze(data);
