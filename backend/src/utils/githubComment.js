'use strict';

const ICONS = { critical: '🔴', error: '🟠', warning: '🟡', info: '🔵' };
const MAX_BODY = 60_000; // GitHub rejects bodies over 65,536 characters

// Model text can echo attacker-written PR content. Stop it from pinging people:
// break @mentions outside code spans with a zero-width space.
function defuseMentions(text) {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/@(?=[a-z0-9])/gi, '@\u200b')))
    .join('');
}

function fence(code) {
  const longest = Math.max(2, ...(code.match(/`+/g) || []).map((m) => m.length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}\n${code}\n${ticks}`;
}

function formatComment(c) {
  const parts = [
    `${ICONS[c.severity]} **${defuseMentions(c.title)}** (${c.severity}, ${c.category})`,
    defuseMentions(c.body),
  ];
  if (c.suggestion) parts.push(`Suggested change:\n${fence(c.suggestion)}`);
  const refs = c.citations.map((r) =>
    r.source === 'rag:doc'
      ? `[${r.title}](${r.url})`
      : `\`${r.file}${r.lines ? `:${r.lines}` : ''}\``,
  );
  if (refs.length) parts.push(`References: ${refs.join(', ')}`);
  return parts.join('\n\n');
}

/** Split a review into inline comments and a body holding everything else. */
function toGithubReview(review) {
  const inline = review.comments.filter((c) => c.inDiff);
  const rest = review.comments.filter((c) => !c.inDiff); // GitHub rejects lines outside the diff
  const sections = [
    `## AI code review\n\n**Overall risk:** ${review.overallRisk}\n\n${defuseMentions(review.summary)}`,
  ];
  if (rest.length) {
    sections.push(
      `### Other findings\n\n${rest
        .map((c) => `\`${c.file}:${c.line}\`\n\n${formatComment(c)}`)
        .join('\n\n---\n\n')}`,
    );
  }
  sections.push('_Generated automatically. Verify before acting on it._');
  return {
    commitId: review.headSha,
    summary: sections.join('\n\n').slice(0, MAX_BODY),
    comments: inline.map((c) => ({ path: c.file, line: c.line, body: formatComment(c) })),
  };
}

module.exports = { toGithubReview, defuseMentions };
