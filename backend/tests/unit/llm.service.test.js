'use strict';

const redis = require('../../src/config/redis');
const mock = require('../../src/services/ai/mock.provider');
const { completeJSON } = require('../../src/services/llm.service');
const { parseOutput } = require('../../src/services/review.schema');

const good = { file: 'a.js', comments: [] };
const reply = (text) => ({ text, tokensIn: 10, tokensOut: 5 });
const call = () =>
  completeJSON({
    kind: 'file',
    model: 'm',
    maxTokens: 10,
    messages: [{ role: 'user', content: 'hi' }],
  });

describe('completeJSON', () => {
  beforeEach(async () => {
    await redis.connect();
    await redis.getRedis().flushall();
  });
  afterAll(() => redis.close());

  it('retries once with the validation error, then caches the result', async () => {
    const spy = jest
      .spyOn(mock, 'chatJSON')
      .mockResolvedValueOnce(reply('{"file": "a.js"}'))
      .mockResolvedValueOnce(reply(JSON.stringify(good)));
    expect(await call()).toEqual({ data: good, tokensIn: 20, tokensOut: 10, cacheHit: false });
    expect(spy.mock.calls[1][0].messages.at(-1).content).toContain('comments');
    expect(await call()).toMatchObject({ data: good, tokensIn: 0, cacheHit: true });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('fails loudly after two malformed outputs and caches nothing', async () => {
    const spy = jest.spyOn(mock, 'chatJSON').mockResolvedValue(reply('sorry, no'));
    await expect(call()).rejects.toMatchObject({ code: 'LLM_MALFORMED' });
    await expect(call()).rejects.toThrow(/not valid JSON/);
    expect(spy).toHaveBeenCalledTimes(4);
  });
});

describe('parseOutput', () => {
  const comment = {
    line: 1,
    severity: 'info',
    category: 'quality',
    title: 't',
    body: 'b',
    confidence: 0.5,
  };
  const parse = (c) => parseOutput('file', JSON.stringify({ file: 'a', comments: [c] }));

  it('accepts fenced JSON, null optionals and extra keys', () => {
    const text = `\`\`\`json\n${JSON.stringify({ file: 'a', extra: 1, comments: [{ ...comment, endLine: null, suggestion: null }] })}\n\`\`\``;
    expect(parseOutput('file', text).data).toEqual({ file: 'a', comments: [comment] });
  });

  it.each([
    ['severity', { severity: 'blocker' }],
    ['line', { line: 0 }],
    ['confidence', { confidence: 2 }],
    ['title', { title: 'x'.repeat(121) }],
  ])('rejects an invalid %s', (field, patch) => {
    expect(parse({ ...comment, ...patch }).error).toContain(field);
  });
});
