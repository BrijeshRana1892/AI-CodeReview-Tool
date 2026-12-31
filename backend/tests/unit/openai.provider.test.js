'use strict';

const openai = require('../../src/services/ai/openai.provider');
const { jsonResponse } = require('../fixtures/github');

describe('openai provider', () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => openai.resetForTests());
  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('requests JSON output and reports usage', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({
        choices: [{ message: { content: '{}' } }],
        usage: { prompt_tokens: 3, completion_tokens: 1 },
      }),
    );
    const res = await openai.chatJSON({
      model: 'gpt-4o-mini',
      maxTokens: 50,
      messages: [{ role: 'user', content: 'x' }],
      meta: { secret: 'not sent' },
    });
    expect(res).toEqual({ text: '{}', tokensIn: 3, tokensOut: 1 });
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(String(url)).toBe('https://api.openai.com/v1/chat/completions');
    expect(JSON.parse(init.body)).toEqual({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'x' }],
      temperature: 0.2,
      max_tokens: 50,
      response_format: { type: 'json_object' },
    });
  });

  it('returns embeddings in input order', async () => {
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({
        data: [
          { index: 1, embedding: [2] },
          { index: 0, embedding: [1] },
        ],
      }),
    );
    expect(await openai.embed(['a', 'b'])).toEqual([[1], [2]]);
  });

  it('maps upstream errors to 502 and reports ping status', async () => {
    globalThis.fetch = jest.fn(async () => jsonResponse({ error: { message: 'bad key' } }, 401));
    await expect(openai.embed(['a'])).rejects.toMatchObject({ status: 502, code: 'AI_ERROR' });
    expect(await openai.ping()).toBe('down');
    globalThis.fetch = jest.fn(async () => jsonResponse({ id: 'gpt-4o-mini' }));
    expect(await openai.ping()).toBe('ok');
  });
});
