'use strict';

const Ajv = require('ajv/dist/2020');

const SEVERITIES = ['info', 'warning', 'error', 'critical'];
const CATEGORIES = ['security', 'quality', 'design', 'best-practice', 'performance'];
const RISKS = ['low', 'medium', 'high'];

const fileReviewSchema = {
  type: 'object',
  required: ['file', 'comments'],
  additionalProperties: false,
  properties: {
    file: { type: 'string' },
    summary: { type: 'string', maxLength: 800 },
    overallRisk: { enum: RISKS },
    comments: {
      type: 'array',
      maxItems: 25,
      items: {
        type: 'object',
        required: ['line', 'severity', 'category', 'title', 'body', 'confidence'],
        additionalProperties: false,
        properties: {
          line: { type: 'integer', minimum: 1 },
          endLine: { type: 'integer', minimum: 1 },
          severity: { enum: SEVERITIES },
          category: { enum: CATEGORIES },
          title: { type: 'string', maxLength: 120 },
          body: { type: 'string', maxLength: 2000 },
          suggestion: { type: ['string', 'null'], maxLength: 1500 },
          ruleId: { type: 'string' },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          citations: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                source: { enum: ['repo:file', 'rag:doc'] },
                file: { type: 'string' },
                lines: { type: 'string' },
                docId: { type: 'string' },
                url: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

const summarySchema = {
  type: 'object',
  required: ['summary', 'overallRisk'],
  additionalProperties: false,
  properties: {
    summary: { type: 'string', maxLength: 2000 },
    overallRisk: { enum: RISKS },
    topIssues: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 300 } },
  },
};

// removeAdditional: stray extra keys are harmless and not worth a repair call.
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, removeAdditional: true });
const validators = {
  file: ajv.compile(fileReviewSchema),
  summary: ajv.compile(summarySchema),
};

// Models often send null for optional fields; treat that as "absent".
function dropNulls(value) {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => [k, dropNulls(v)]),
    );
  }
  return value;
}

/** Parse and validate model output. Returns { data } or { error }. */
function parseOutput(kind, text) {
  let data;
  try {
    const body = text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    data = dropNulls(JSON.parse(body));
  } catch (err) {
    return { error: `not valid JSON (${err.message})` };
  }
  const validate = validators[kind];
  if (!validate(data)) return { error: ajv.errorsText(validate.errors, { dataVar: 'output' }) };
  return { data };
}

module.exports = { fileReviewSchema, summarySchema, parseOutput, SEVERITIES, RISKS };
