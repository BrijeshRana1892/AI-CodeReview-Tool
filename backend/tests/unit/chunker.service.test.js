'use strict';

const { chunkCode, MAX_CHUNK_TOKENS } = require('../../src/services/chunker.service');

const body = (n) => Array.from({ length: n }, (_, i) => `  total += values[${i}] * 2;`).join('\n');
const fn = (name, n) =>
  `export function ${name}(values) {\n  let total = 0;\n${body(n)}\n  return total;\n}`;

// text must be the exact source of its line range, or citations would be wrong.
function expectExactRanges(chunks, content) {
  const lines = content.split('\n');
  for (const c of chunks) {
    expect(c.text).toBe(lines.slice(c.startLine - 1, c.endLine).join('\n'));
  }
}

describe('chunkCode', () => {
  it('keeps functions whole and records their symbols', async () => {
    const content = `import a from 'a';\n\n${fn('one', 30)}\n\n${fn('two', 30)}\n`;
    const chunks = await chunkCode({ path: 'src/x.js', content });
    expect(chunks.map((c) => c.symbolKinds)).toEqual([['function:one'], ['function:two']]);
    expect(chunks[1].embedText).toContain("import a from 'a';");
    expect(chunks[1].text).not.toContain('import a');
    expectExactRanges(chunks, content);
  });

  it('merges small neighbours', async () => {
    const content = [1, 2, 3].map((i) => fn(`f${i}`, 5)).join('\n\n');
    const chunks = await chunkCode({ path: 'src/x.ts', content });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].symbolKinds).toEqual(['function:f1', 'function:f2', 'function:f3']);
  });

  it('splits a large class by method', async () => {
    const methods = [1, 2, 3].map((i) => `  m${i}(values) {\n    let total = 0;\n${body(35)}\n  }`);
    const content = `export class Big {\n${methods.join('\n\n')}\n}\n`;
    const chunks = await chunkCode({ path: 'src/big.js', content });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap((c) => c.symbolKinds)).toEqual(
      expect.arrayContaining(['class:Big', 'method:m1', 'method:m3']),
    );
    expectExactRanges(chunks, content);
  });

  it('windows an oversized function with overlap and full coverage', async () => {
    const content = fn('huge', 200);
    const chunks = await chunkCode({ path: 'src/h.js', content });
    expect(chunks.length).toBeGreaterThan(1);
    for (let i = 1; i < chunks.length; i += 1) {
      expect(chunks[i].startLine).toBeLessThanOrEqual(chunks[i - 1].endLine);
      expect(chunks[i].startLine).toBeGreaterThan(chunks[i - 1].startLine);
    }
    expect(chunks.at(-1).endLine).toBe(content.split('\n').length);
    expect(Math.max(...chunks.map((c) => c.tokenCount))).toBeLessThanOrEqual(MAX_CHUNK_TOKENS);
    expectExactRanges(chunks, content);
  });

  it('parses python and falls back to line windows for unknown languages', async () => {
    const py = `def compute(values):\n${Array.from({ length: 20 }, (_, i) => `    x${i} = values[${i}]`).join('\n')}\n    return x1\n`;
    expect((await chunkCode({ path: 'a.py', content: py }))[0].symbolKinds).toEqual([
      'function:compute',
    ]);
    const other = await chunkCode({ path: 'a.rb', content: py });
    expect(other[0]).toMatchObject({ language: 'text', startLine: 1, symbolKinds: [] });
  });

  it('handles concurrent first use, tiny files and special tokens', async () => {
    const special = `${fn('t', 10)}\n// <|endoftext|>\n`;
    const [a, b, tiny] = await Promise.all([
      chunkCode({ path: 'a.tsx', content: special }),
      chunkCode({ path: 'b.js', content: special }),
      chunkCode({ path: 'c.js', content: 'x();' }),
    ]);
    expect(a[0].symbolKinds).toEqual(['function:t']);
    expect(b[0].symbolKinds).toEqual(['function:t']);
    expect(tiny).toEqual([]);
  });
});
