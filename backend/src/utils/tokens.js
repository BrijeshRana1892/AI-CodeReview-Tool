'use strict';

const { Tiktoken } = require('js-tiktoken/lite');
const cl100k = require('js-tiktoken/ranks/cl100k_base');

let encoder;

function encode(text) {
  if (!encoder) encoder = new Tiktoken(cl100k.default || cl100k);
  // Treat special-token strings such as <|endoftext|> in source code as plain text.
  return encoder.encode(text, [], []);
}

function countTokens(text) {
  return encode(text).length;
}

// Keep whole lines from the top until the budget is spent.
function truncateLines(text, maxTokens) {
  if (countTokens(text) <= maxTokens) return { text, truncated: false };
  const kept = [];
  let used = 0;
  for (const line of text.split('\n')) {
    const cost = countTokens(`${line}\n`);
    if (used + cost > maxTokens) break;
    kept.push(line);
    used += cost;
  }
  // A single over-long line: fall back to a character cut.
  if (kept.length === 0) return { text: text.slice(0, maxTokens * 2), truncated: true };
  return { text: kept.join('\n'), truncated: true };
}

module.exports = { countTokens, truncateLines };
