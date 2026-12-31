'use strict';

const { toGithubReview, defuseMentions } = require('../../src/utils/githubComment');

const comment = {
  file: 'a.js',
  line: 3,
  severity: 'error',
  category: 'security',
  title: 'T',
  body: 'B',
  suggestion: null,
  citations: [],
  inDiff: true,
};
const review = (comments) => ({ headSha: 'sha', overallRisk: 'high', summary: 'S', comments });

describe('toGithubReview', () => {
  it('sends in-diff findings inline and puts the rest in the body', () => {
    const out = toGithubReview(
      review([comment, { ...comment, line: 99, title: 'Far away', inDiff: false }]),
    );
    expect(out.commitId).toBe('sha');
    expect(out.comments).toHaveLength(1);
    expect(out.comments[0]).toMatchObject({ path: 'a.js', line: 3 });
    expect(out.summary).toContain('`a.js:99`');
    expect(out.summary).toContain('Far away');
  });

  it('fences suggestions that contain backticks and lists references', () => {
    const [c] = toGithubReview(
      review([
        {
          ...comment,
          suggestion: 'a ``` b',
          citations: [
            { source: 'rag:doc', docId: 'd', title: 'Doc', url: 'https://x.test' },
            { source: 'repo:file', file: 'b.js', lines: '1-2' },
          ],
        },
      ]),
    ).comments;
    expect(c.body).toContain('````\na ``` b\n````');
    expect(c.body).toContain('References: [Doc](https://x.test), `b.js:1-2`');
  });

  it('defuses mentions except inside code', () => {
    expect(defuseMentions('ping @octocat and `@Override`')).toBe(
      'ping @\u200boctocat and `@Override`',
    );
  });
});
