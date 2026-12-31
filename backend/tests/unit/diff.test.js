'use strict';

const parseDiff = require('parse-diff');
const diffUtil = require('../../src/utils/diff');
const { unifiedDiff } = require('../fixtures/github');

const [file] = parseDiff(unifiedDiff);

describe('diff utils', () => {
  it('renders head-side line numbers', () => {
    expect(diffUtil.renderDiff(file)).toMatchInlineSnapshot(`
"@@ -1,3 +1,4 @@
    1  function hello() {
      -  return 'hi';
    2 +  return 'hello';
    3 +  // greeting
    4  }"
`);
  });

  it('lists commentable and added lines', () => {
    expect([...diffUtil.commentableLines(file)]).toEqual([1, 2, 3, 4]);
    expect(diffUtil.addedLines(file)).toEqual([
      { line: 2, text: "  return 'hello';" },
      { line: 3, text: '  // greeting' },
    ]);
  });

  it('ignores the no-newline marker', () => {
    const [f] = parseDiff(
      'diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n\\ No newline at end of file\n',
    );
    expect(diffUtil.addedLines(f)).toEqual([{ line: 1, text: 'y' }]);
    expect(diffUtil.renderDiff(f)).not.toContain('No newline');
  });

  it('merges overlapping context windows and clamps to the file', () => {
    const content = Array.from({ length: 100 }, (_, i) => `L${i + 1}`).join('\n');
    const f = {
      chunks: [
        { newStart: 5, newLines: 2 },
        { newStart: 12, newLines: 1 },
        { newStart: 90, newLines: 5 },
      ],
    };
    const out = diffUtil.contextWindow(f, content, 5);
    expect(out.split('\n  ...\n')).toHaveLength(2);
    expect(out.startsWith('    1 L1\n')).toBe(true);
    expect(out.endsWith('   99 L99')).toBe(true);
    expect(diffUtil.contextWindow(f, '')).toBe('');
  });
});
