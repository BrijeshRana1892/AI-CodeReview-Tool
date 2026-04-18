'use strict';

const express = require('express');
const redis = require('../config/redis');
const db = require('../config/db');
const { version } = require('../utils/version');

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    version,
  });
});

router.get('/deep', async (_req, res) => {
  const [redisStatus, dbStatus] = await Promise.all([redis.ping(), db.ping()]);
  const body = {
    status: redisStatus === 'ok' ? 'ok' : 'degraded',
    redis: redisStatus,
    sqlite: dbStatus,
    openai: 'skipped',
    pinecone: 'skipped',
    github: 'skipped',
    version,
  };
  res.status(body.status === 'ok' ? 200 : 503).json(body);
});

module.exports = router;
