'use strict';

// Offline stand-in for OpenAI, used by tests, e2e and key-less demos.
// Embeddings are hashed bags of words; "reviews" are regex rules over added
// lines. Output is labelled so it cannot be mistaken for a model's review.

const { createHash } = require('node:crypto');
const { countTokens } = require('../../utils/tokens');

const DIM = 1536;

const RULES = [
  {
    re: /\beval\s*\(|new Function\s*\(/,
    severity: 'critical',
    category: 'security',
    ruleId: 'sec.code-injection',
    title: 'Avoid evaluating dynamic code',
    body: 'Evaluating strings as code allows injection if any part is user-controlled.',
  },
  {
    re: /(SELECT|INSERT|UPDATE|DELETE)\b.*(\$\{|["'`]\s*\+|%s|\.format\()/i,
    severity: 'critical',
    category: 'security',
    ruleId: 'sec.sql-injection',
    title: 'Use a parameterized query',
    body: 'SQL is built by string interpolation. Bind values as parameters instead.',
  },
  {
    re: /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{6,}['"]/i,
    severity: 'error',
    category: 'security',
    ruleId: 'sec.hardcoded-secret',
    title: 'Do not hardcode credentials',
    body: 'Move this value to configuration or a secret manager and rotate it.',
  },
  {
    re: /\.innerHTML\s*=|dangerouslySetInnerHTML/,
    severity: 'error',
    category: 'security',
    ruleId: 'sec.xss',
    title: 'Unsafe HTML sink',
    body: 'Assigning HTML from variables can lead to XSS. Render text or sanitize first.',
  },
  {
    re: /^\s*except\s*:|catch\s*(\([^)]*\))?\s*\{\s*\}/,
    severity: 'warning',
    category: 'quality',
    ruleId: 'qual.swallowed-error',
    title: 'Error is swallowed',
    body: 'Handle, log or re-throw the error so failures stay visible.',
  },
  {
    re: /[^=!]==[^=]/,
    lang: /\.(jsx?|tsx?|mjs|cjs)$/,
    severity: 'warning',
    category: 'best-practice',
    ruleId: 'js.strict-equality',
    title: 'Prefer strict equality',
    body: '`==` coerces operand types. Use `===` unless coercion is intended.',
  },
  {
    re: /console\.log\(/,
    severity: 'info',
    category: 'quality',
    ruleId: 'qual.debug-logging',
    title: 'Leftover debug logging',
    body: 'Remove this or route it through the project logger.',
  },
];

function embedOne(text) {
  const v = new Array(DIM).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]{2,}/g) || []) {
    const h = createHash('md5').update(word).digest();
    v[h.readUInt32LE(0) % DIM] += 1;
  }
  const norm = Math.hypot(...v);
  if (norm === 0) v[0] = 1; // cosine is undefined for a zero vector
  return norm === 0 ? v : v.map((x) => x / norm);
}

async function embed(texts) {
  return texts.map(embedOne);
}

function reviewFile({ path, addedLines, kbDocs = [] }) {
  const comments = [];
  for (const { line, text } of addedLines) {
    for (const rule of RULES) {
      if (rule.lang && !rule.lang.test(path)) continue;
      if (!rule.re.test(text)) continue;
      const { re: _re, lang: _lang, ...rest } = rule;
      const doc = kbDocs.find((d) => d.ruleId === rule.ruleId);
      comments.push({
        ...rest,
        line,
        confidence: 0.5,
        citations: doc ? [{ source: 'rag:doc', docId: doc.docId }] : [],
      });
    }
  }
  return {
    file: path,
    summary: `[mock] ${comments.length} rule match(es) in ${path}.`,
    overallRisk: 'low',
    comments: comments.slice(0, 25),
  };
}

async function chatJSON({ messages, meta }) {
  const out =
    meta.kind === 'summary'
      ? {
          summary: `[mock] Offline rule-based review of ${meta.fileCount} file(s): ${meta.commentCount} finding(s). Not produced by an AI model.`,
          overallRisk: 'low',
          topIssues: meta.topTitles,
        }
      : reviewFile(meta);
  const text = JSON.stringify(out);
  return {
    text,
    tokensIn: countTokens(messages.map((m) => m.content).join('\n')),
    tokensOut: countTokens(text),
  };
}

module.exports = { name: 'mock', embed, chatJSON, ping: async () => 'mock' };
