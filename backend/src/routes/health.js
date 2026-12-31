'use strict';

const express = require('express');
const redis = require('../config/redis');
const db = require('../config/db');
const env = require('../config/env');
const github = require('../services/github.service');
const vectors = require('../services/vectorstore.service');
const { getProvider } = require('../services/ai');
const { version } = require('../utils/version');

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    version,
  });
});

// External checks cost quota and time: remember them briefly.
const EXTERNAL_TTL_MS = 60_000;
let external = { at: 0, value: null };

async function checkExternal() {
  if (external.value && Date.now() - external.at < EXTERNAL_TTL_MS) return external.value;
  const [openai, pinecone, gh] = await Promise.all([
    getProvider().ping(),
    env.VECTOR_STORE === 'pinecone' ? vectors.ping() : 'skipped',
    env.GITHUB_TOKEN ? github.ping() : 'skipped',
  ]);
  external = { at: Date.now(), value: { openai, pinecone, github: gh } };
  return external.value;
}

router.get('/deep', async (_req, res) => {
  const [redisStatus, dbStatus, ext] = await Promise.all([
    redis.ping(),
    db.ping(),
    checkExternal(),
  ]);
  const healthy =
    dbStatus === 'ok' && redisStatus !== 'down' && !Object.values(ext).includes('down');
  const body = {
    status: healthy ? 'ok' : 'degraded',
    redis: redisStatus,
    sqlite: dbStatus,
    ...ext,
    version,
  };
  res.status(body.status === 'ok' ? 200 : 503).json(body);
});

module.exports = router;
