'use strict';

const env = require('../config/env');
const cache = require('./cache.service');
const { getProvider } = require('./ai');
const { countTokens, truncateLines } = require('../utils/tokens');
const { sha256 } = require('../utils/hash');

const TTL = 30 * 24 * 60 * 60;
const MAX_INPUTS = 100;
const MAX_BATCH_TOKENS = 8000;

function cacheKey(text) {
  const model = env.AI_PROVIDER === 'mock' ? 'mock' : env.OPENAI_EMBED_MODEL;
  return `acr:rag:embed:${model}:${sha256(text)}`;
}

/** Embed texts in order. Returns { vectors, cacheHits }. */
async function embedTexts(inputs) {
  const texts = inputs.map((t) => truncateLines(t, MAX_BATCH_TOKENS).text);
  const vectors = await Promise.all(texts.map((t) => cache.getJSON(cacheKey(t))));
  const cacheHits = vectors.filter(Boolean).length;

  const batches = [];
  let batch = [];
  let tokens = 0;
  texts.forEach((text, i) => {
    if (vectors[i]) return;
    const cost = countTokens(text);
    if (batch.length && (batch.length >= MAX_INPUTS || tokens + cost > MAX_BATCH_TOKENS)) {
      batches.push(batch);
      batch = [];
      tokens = 0;
    }
    batch.push(i);
    tokens += cost;
  });
  if (batch.length) batches.push(batch);

  for (const indexes of batches) {
    const fresh = await getProvider().embed(indexes.map((i) => texts[i]));
    await Promise.all(
      indexes.map((i, j) => {
        vectors[i] = fresh[j];
        return cache.setJSON(cacheKey(texts[i]), fresh[j], TTL);
      }),
    );
  }
  return { vectors, cacheHits };
}

module.exports = { embedTexts };
