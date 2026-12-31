'use strict';

const OpenAI = require('openai');
const createError = require('http-errors');
const env = require('../../config/env');

let client;

function getClient() {
  if (!env.OPENAI_API_KEY) {
    throw createError(503, 'OPENAI_API_KEY is not set (or use AI_PROVIDER=mock)', {
      code: 'AI_NOT_CONFIGURED',
      expose: true,
    });
  }
  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      maxRetries: 3, // SDK backs off exponentially on 429/5xx
      timeout: 60_000,
      fetch: (...args) => globalThis.fetch(...args),
    });
  }
  return client;
}

// Upstream auth/quota problems are ours, not the API caller's: surface as 502.
function wrap(err) {
  if (err.code === 'AI_NOT_CONFIGURED') return err;
  return createError(502, `OpenAI request failed: ${err.message}`, { code: 'AI_ERROR' });
}

async function embed(texts) {
  try {
    const res = await getClient().embeddings.create({
      model: env.OPENAI_EMBED_MODEL,
      input: texts,
      encoding_format: 'float',
    });
    return res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  } catch (err) {
    throw wrap(err);
  }
}

async function chatJSON({ messages, model, maxTokens }) {
  try {
    const res = await getClient().chat.completions.create({
      model,
      messages,
      temperature: 0.2,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
    });
    return {
      text: res.choices[0]?.message?.content ?? '',
      tokensIn: res.usage?.prompt_tokens ?? 0,
      tokensOut: res.usage?.completion_tokens ?? 0,
    };
  } catch (err) {
    throw wrap(err);
  }
}

async function ping() {
  if (!env.OPENAI_API_KEY) return 'skipped';
  try {
    await getClient().models.retrieve(env.OPENAI_CHAT_MODEL, { timeout: 5000, maxRetries: 0 });
    return 'ok';
  } catch {
    return 'down';
  }
}

function resetForTests() {
  client = undefined;
}

module.exports = { name: 'openai', embed, chatJSON, ping, resetForTests };
