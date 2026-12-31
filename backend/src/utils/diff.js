'use strict';

// Helpers over the parse-diff file shape: { from, to, chunks: [{ content, newStart, newLines, changes }] }

const newLine = (c) => (c.type === 'normal' ? c.ln2 : c.type === 'add' ? c.ln : null);
const isEofMarker = (c) => c.content.startsWith('\\');

/** Diff text with head-side line numbers, so the model can cite exact lines. */
function renderDiff(file) {
  return file.chunks
    .map((chunk) =>
      [
        chunk.content,
        ...chunk.changes
          .filter((c) => !isEofMarker(c))
          .map((c) => `${String(newLine(c) ?? '').padStart(5)} ${c.content}`),
      ].join('\n'),
    )
    .join('\n');
}

/** Head-side lines GitHub accepts for inline comments. */
function commentableLines(file) {
  const lines = new Set();
  for (const chunk of file.chunks) {
    for (const c of chunk.changes) {
      const n = newLine(c);
      if (n !== null) lines.add(n);
    }
  }
  return lines;
}

function addedLines(file) {
  return file.chunks.flatMap((chunk) =>
    chunk.changes
      .filter((c) => c.type === 'add' && !isEofMarker(c))
      .map((c) => ({ line: c.ln, text: c.content.slice(1) })),
  );
}

/** Head file excerpts of ±pad lines around each hunk, overlapping ranges merged. */
function contextWindow(file, content, pad = 20) {
  if (!content) return '';
  const lines = content.split('\n');
  const ranges = [];
  for (const chunk of file.chunks) {
    const start = Math.max(1, chunk.newStart - pad);
    const end = Math.min(lines.length, chunk.newStart + chunk.newLines - 1 + pad);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end + 1) prev.end = Math.max(prev.end, end);
    else if (start <= end) ranges.push({ start, end });
  }
  return ranges
    .map(({ start, end }) =>
      lines
        .slice(start - 1, end)
        .map((l, i) => `${String(start + i).padStart(5)} ${l}`)
        .join('\n'),
    )
    .join('\n  ...\n');
}

module.exports = { renderDiff, commentableLines, addedLines, contextWindow };
