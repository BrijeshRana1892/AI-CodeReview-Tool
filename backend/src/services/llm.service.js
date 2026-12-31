'use strict';

const createError = require('http-errors');
const cache = require('./cache.service');
const { getProvider } = require('./ai');
const { parseOutput } = require('./review.schema');
const { sha256 } = require('../utils/hash');

const TTL = 7 * 24 * 60 * 60;

/**
 * Ask for schema-valid JSON: cached, with one repair retry on malformed output.
 * Only validated output is cached. Returns { data, tokensIn, tokensOut, cacheHit }.
 */
async function completeJSON({ kind, messages, model, maxTokens, meta }) {
  const provider = getProvider();
  const key = `acr:llm:resp:${sha256(JSON.stringify([provider.name, model, messages]))}`;
  const cached = await cache.getJSON(key);
  if (cached) return { data: cached, tokensIn: 0, tokensOut: 0, cacheHit: true };

  let tokensIn = 0;
  let tokensOut = 0;
  let convo = messages;
  let problem;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await provider.chatJSON({
      messages: convo,
      model,
      maxTokens,
      meta: { ...meta, kind },
    });
    tokensIn += res.tokensIn;
    tokensOut += res.tokensOut;
    const { data, error } = parseOutput(kind, res.text);
    if (data) {
      await cache.setJSON(key, data, TTL);
      return { data, tokensIn, tokensOut, cacheHit: false };
    }
    problem = error;
    convo = [
      ...messages,
      { role: 'assistant', content: res.text || '(empty)' },
      {
        role: 'user',
        content: `That output was rejected: ${error}. Return the corrected JSON object only, matching the schema exactly. Shorten it if it was cut off.`,
      },
    ];
  }
  throw createError(502, `Model output failed validation twice: ${problem}`, {
    code: 'LLM_MALFORMED',
  });
}

module.exports = { completeJSON };
