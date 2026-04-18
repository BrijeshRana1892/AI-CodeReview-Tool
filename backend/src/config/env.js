'use strict';

const path = require('node:path');
const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  SQLITE_PATH: z.string().default('./data/acr.sqlite'),
  GITHUB_API_BASE: z.string().default('https://api.github.com'),

  GITHUB_TOKEN: z.string().optional().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().optional().default(''),

  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_CHAT_MODEL: z.string().default('gpt-4o-mini'),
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

module.exports = Object.freeze(parsed.data);
