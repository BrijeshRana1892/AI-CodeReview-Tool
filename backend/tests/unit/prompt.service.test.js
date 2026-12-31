'use strict';

const parseDiff = require('parse-diff');
const { buildFilePrompt, buildSummaryPrompt } = require('../../src/services/prompt.service');
const { fileReviewSchema } = require('../../src/services/review.schema');
const { unifiedDiff } = require('../fixtures/github');

const input = {
  repo: { fullName: 'acme/widgets' },
  pull: { number: 7, title: 'Greeting', body: 'Please review.' },
  headSha: 'abc123',
  file: parseDiff(unifiedDiff)[0],
  headContent: "function hello() {\n  return 'hello';\n  // greeting\n}\n",
  repoChunks: [
    { path: 'src/b.js', language: 'javascript', startLine: 5, endLine: 6, text: 'const b = 1;' },
  ],
  kbDocs: [
    { docId: 'd1', title: 'Doc', source: 'Src', url: 'https://x.test', text: 'Be careful.' },
  ],
};

describe('buildFilePrompt', () => {
  it('matches the golden prompt', () => {
    const [system, user] = buildFilePrompt(input);
    expect(system.role).toBe('system');
    expect(user.content.replace(JSON.stringify(fileReviewSchema), '<schema>')).toMatchSnapshot();
  });

  it('caps an oversized diff and handles missing context', () => {
    const big = {
      to: 'big.js',
      chunks: [
        {
          content: '@@ -0,0 +1,5000 @@',
          newStart: 1,
          newLines: 5000,
          changes: Array.from({ length: 5000 }, (_, i) => ({
            type: 'add',
            ln: i + 1,
            content: `+call(${i});`,
          })),
        },
      ],
    };
    const [, user] = buildFilePrompt({
      ...input,
      pull: { number: 1, title: 'x', body: null },
      file: big,
      headContent: '',
      repoChunks: [],
      kbDocs: [],
    });
    expect(user.content).toContain('[truncated]');
    expect(user.content).not.toContain('call(4999)');
    expect(user.content).toContain('(no description)');
    expect(user.content).toContain('(unavailable)');
  });
});

it('buildSummaryPrompt lists findings compactly', () => {
  const [, user] = buildSummaryPrompt({
    ...input,
    fileReviews: [
      {
        file: 'a.js',
        summary: 's',
        overallRisk: 'low',
        comments: [{ severity: 'info', category: 'quality', line: 3, title: 'T' }],
      },
    ],
  });
  expect(user.content).toContain('[info/quality] L3: T');
});
