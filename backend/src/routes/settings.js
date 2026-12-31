'use strict';

const express = require('express');
const { z } = require('zod');
const env = require('../config/env');
const settings = require('../services/settings.service');

const router = express.Router();

const UpdateSchema = z
  .object({
    chatModel: z.enum(settings.CHAT_MODELS),
    autoReview: z.boolean(),
    autoPost: z.boolean(),
  })
  .partial()
  .strict();

// Keys are reported as set/unset only. They are configured through the
// environment because this API has no authentication.
function view() {
  return {
    ...settings.getSettings(),
    chatModels: settings.CHAT_MODELS,
    largePrModel: env.OPENAI_CHAT_MODEL_LARGE,
    aiProvider: env.AI_PROVIDER,
    vectorStore: env.VECTOR_STORE,
    queueDriver: env.QUEUE_DRIVER,
    keys: {
      GITHUB_TOKEN: Boolean(env.GITHUB_TOKEN),
      GITHUB_WEBHOOK_SECRET: Boolean(env.GITHUB_WEBHOOK_SECRET),
      OPENAI_API_KEY: Boolean(env.OPENAI_API_KEY),
      PINECONE_API_KEY: Boolean(env.PINECONE_API_KEY),
    },
    webhookPath: '/api/webhooks/github',
    webhookUrl: env.PUBLIC_URL ? `${env.PUBLIC_URL.replace(/\/$/, '')}/api/webhooks/github` : null,
  };
}

router.get('/', (_req, res, next) => {
  try {
    res.json(view());
  } catch (err) {
    next(err);
  }
});

router.put('/', (req, res, next) => {
  try {
    settings.updateSettings(UpdateSchema.parse(req.body ?? {}));
    res.json(view());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
