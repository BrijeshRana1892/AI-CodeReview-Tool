'use strict';

const { randomUUID } = require('node:crypto');
const createError = require('http-errors');
const env = require('../config/env');
const logger = require('../config/logger');
const { getDb } = require('../config/db');
const queues = require('../queues');
const github = require('./github.service');
const kb = require('./kb.service');
const llm = require('./llm.service');
const rag = require('./rag.service');
const repoService = require('./repo.service');
const settings = require('./settings.service');
const { buildFilePrompt, buildSummaryPrompt } = require('./prompt.service');
const { SEVERITIES, RISKS } = require('./review.schema');
const { renderDiff, commentableLines, addedLines, contextWindow } = require('../utils/diff');
const { isGenerated } = require('../utils/files');
const { mapLimit } = require('../utils/async');
const { toGithubReview } = require('../utils/githubComment');

const FILE_CONCURRENCY = 4;
const LARGE_PR_FILES = 10;
const SYNC_MAX_FILES = 3;
const SYNC_MAX_LINES = 200;
const TOKENS_PER_FILE = 2000;

const nowIso = () => new Date().toISOString();
const rank = (c) => SEVERITIES.indexOf(c.severity);

function rowToReview(row) {
  const result = row.result_json ? JSON.parse(row.result_json) : {};
  return {
    id: row.id,
    repoId: row.repo_id,
    prNumber: row.pr_number,
    status: row.status,
    trigger: row.trigger_source,
    headSha: row.head_sha,
    model: row.model,
    summary: row.summary,
    overallRisk: row.overall_risk,
    topIssues: result.topIssues || [],
    comments: result.comments || [],
    skippedFiles: result.skippedFiles || [],
    warnings: result.warnings || [],
    metrics: row.metrics_json ? JSON.parse(row.metrics_json) : null,
    error: row.error,
    postedAt: row.posted_at,
    postedCommentIds: row.posted_ids_json ? JSON.parse(row.posted_ids_json) : null,
    postError: row.post_error,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function getReview(id) {
  const row = getDb().prepare('SELECT * FROM reviews WHERE id = ?').get(id);
  if (!row) throw createError(404, 'Review not found', { code: 'NOT_FOUND' });
  return rowToReview(row);
}

function listReviews({ repoId, prNumber, limit = 50 } = {}) {
  return getDb()
    .prepare(
      `SELECT * FROM reviews
       WHERE (@repoId IS NULL OR repo_id = @repoId) AND (@prNumber IS NULL OR pr_number = @prNumber)
       ORDER BY created_at DESC, rowid DESC LIMIT @limit`,
    )
    .all({ repoId: repoId ?? null, prNumber: prNumber ?? null, limit })
    .map(rowToReview);
}

function deleteReview(id) {
  const { changes } = getDb().prepare('DELETE FROM reviews WHERE id = ?').run(id);
  if (!changes) throw createError(404, 'Review not found', { code: 'NOT_FOUND' });
}

function findWebhookReview(repoId, prNumber, headSha) {
  const row = getDb()
    .prepare(
      `SELECT * FROM reviews WHERE repo_id = ? AND pr_number = ? AND head_sha = ?
       AND trigger_source = 'webhook' AND status != 'failed' LIMIT 1`,
    )
    .get(repoId, prNumber, headSha);
  return row ? rowToReview(row) : null;
}

function getStats() {
  const db = getDb();
  const reviews = db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(status = 'completed'), 0) AS completed,
              COALESCE(SUM(status = 'failed'), 0) AS failed,
              AVG(CASE WHEN status = 'completed' THEN json_extract(metrics_json, '$.latencyMs') END) AS avgLatencyMs,
              COALESCE(SUM(json_extract(metrics_json, '$.tokensIn')), 0) AS tokensIn,
              COALESCE(SUM(json_extract(metrics_json, '$.tokensOut')), 0) AS tokensOut
       FROM reviews`,
    )
    .get();
  const severities = db
    .prepare(
      `SELECT json_extract(c.value, '$.severity') AS severity, COUNT(*) AS n
       FROM reviews r, json_each(r.result_json, '$.comments') c
       WHERE r.result_json IS NOT NULL GROUP BY 1`,
    )
    .all();
  const repos = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(index_status = 'done'), 0) AS indexed FROM repos`,
    )
    .get();
  return {
    reviews: {
      ...reviews,
      avgLatencyMs: reviews.avgLatencyMs === null ? null : Math.round(reviews.avgLatencyMs),
    },
    repos,
    commentsBySeverity: Object.fromEntries(
      SEVERITIES.map((s) => [s, severities.find((r) => r.severity === s)?.n ?? 0]),
    ),
  };
}

/** Create a review row and run it inline (sync) or queue it (async). */
async function createReview({
  repoId,
  prNumber,
  mode = 'async',
  trigger = 'manual',
  autoPost = false,
}) {
  const repo = repoService.getRepoById(repoId);
  await github.invalidatePull(repo.owner, repo.name, prNumber); // review the current head
  const pull = await github.getPull(repo.owner, repo.name, prNumber);

  if (
    mode === 'sync' &&
    (pull.changedFiles > SYNC_MAX_FILES || pull.additions + pull.deletions > SYNC_MAX_LINES)
  ) {
    throw createError(
      422,
      `Sync mode is limited to ${SYNC_MAX_FILES} files and ${SYNC_MAX_LINES} changed lines`,
      { code: 'PR_TOO_LARGE_FOR_SYNC' },
    );
  }

  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO reviews (id, repo_id, pr_number, status, head_sha, trigger_source, auto_post, created_at)
       VALUES (?, ?, ?, 'queued', ?, ?, ?, ?)`,
    )
    .run(id, repoId, prNumber, pull.head.sha, trigger, autoPost ? 1 : 0, nowIso());

  if (mode === 'sync') return runReview(id);
  await enqueueReview(id);
  return getReview(id);
}

async function enqueueReview(id) {
  try {
    await queues.enqueue('review', { reviewId: id }, `review-${id}`);
  } catch (err) {
    failReview(id, 'Job queue is unavailable');
    throw createError(503, 'Job queue is unavailable', { code: 'QUEUE_UNAVAILABLE', cause: err });
  }
}

/** Re-run an existing review in place (debug). */
async function replayReview(id) {
  const review = getReview(id);
  if (['queued', 'running'].includes(review.status)) {
    throw createError(409, 'Review is still in progress', { code: 'REVIEW_IN_PROGRESS' });
  }
  getDb()
    .prepare(
      `UPDATE reviews SET status = 'queued', error = NULL, completed_at = NULL, auto_post = 0 WHERE id = ?`,
    )
    .run(id);
  await enqueueReview(id);
  return getReview(id);
}

function failReview(id, message) {
  getDb()
    .prepare(`UPDATE reviews SET status = 'failed', error = ?, completed_at = ? WHERE id = ?`)
    .run(message, nowIso(), id);
}

function selectFiles(files) {
  const skipped = [];
  const selected = [];
  for (const file of files) {
    const path = file.to && file.to !== '/dev/null' ? file.to : file.from;
    if (file.to === '/dev/null') skipped.push({ file: path, reason: 'deleted' });
    else if (isGenerated(path)) skipped.push({ file: path, reason: 'generated or vendored' });
    else if (!file.chunks.length) skipped.push({ file: path, reason: 'no text changes' });
    else if (selected.length >= env.MAX_REVIEW_FILES) {
      skipped.push({ file: path, reason: `over the ${env.MAX_REVIEW_FILES}-file limit` });
    } else selected.push(file);
  }
  return { selected, skipped };
}

// Keep only citations that point at material the model was actually shown.
function verifyCitations(citations = [], { path, repoChunks, kbDocs }) {
  return citations.flatMap((c) => {
    if (c.source === 'rag:doc') {
      const doc = kbDocs.find((d) => d.docId === c.docId);
      return doc ? [{ source: 'rag:doc', docId: doc.docId, title: doc.title, url: doc.url }] : [];
    }
    const known = c.file === path || repoChunks.some((r) => r.path === c.file);
    return c.source === 'repo:file' && known
      ? [{ source: 'repo:file', file: c.file, ...(c.lines ? { lines: c.lines } : {}) }]
      : [];
  });
}

async function reviewFile({ repo, pull, headSha, file, model, warnings }) {
  const path = file.to;
  const head = await github.getFileContent(repo.owner, repo.name, path, headSha);
  const headContent = head?.content || '';

  let context = { repoChunks: [], kbDocs: [], cacheHits: 0 };
  try {
    context = await rag.retrieve({
      repo,
      path,
      queryText: `${path}\n${renderDiff(file)}\n${contextWindow(file, headContent)}`,
    });
  } catch (err) {
    // Retrieval improves a review but is not required for one. Say so in the result.
    logger.warn({ err, path }, 'retrieval failed');
    warnings.push(`Reviewed ${path} without retrieved context: ${err.message}`);
  }

  const res = await llm.completeJSON({
    kind: 'file',
    model,
    maxTokens: TOKENS_PER_FILE,
    messages: buildFilePrompt({ repo, pull, headSha, file, headContent, ...context }),
    meta: { path, addedLines: addedLines(file), kbDocs: context.kbDocs },
  });

  const inDiff = commentableLines(file);
  return {
    file: path,
    summary: res.data.summary || '',
    overallRisk: res.data.overallRisk || 'low',
    comments: res.data.comments.map((c) => ({
      id: randomUUID(),
      file: path,
      line: c.line,
      endLine: c.endLine >= c.line ? c.endLine : c.line,
      severity: c.severity,
      category: c.category,
      title: c.title,
      body: c.body,
      suggestion: c.suggestion ?? null,
      ruleId: c.ruleId ?? null,
      confidence: c.confidence,
      citations: verifyCitations(c.citations, { path, ...context }),
      inDiff: inDiff.has(c.line),
    })),
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
    cacheHits: context.cacheHits + (res.cacheHit ? 1 : 0),
  };
}

// The model may understate risk; findings set a floor.
function riskFloor(comments) {
  const worst = Math.max(-1, ...comments.map(rank));
  return worst >= 3 ? 'high' : worst === 2 ? 'medium' : 'low';
}

async function analyze(repo, prNumber) {
  const pull = await github.getPull(repo.owner, repo.name, prNumber);
  const diff = await github.getPullDiff(repo.owner, repo.name, prNumber);
  const { selected, skipped } = selectFiles(diff.files);
  const base = { headSha: diff.headSha, skippedFiles: skipped, warnings: [] };

  if (selected.length === 0) {
    return {
      ...base,
      model: null,
      summary: 'No reviewable changes: every file is deleted, generated, binary or unchanged.',
      overallRisk: 'low',
      topIssues: [],
      comments: [],
      metrics: { filesAnalyzed: 0, tokensIn: 0, tokensOut: 0, cacheHits: 0 },
    };
  }

  try {
    await kb.ensureSeeded();
  } catch (err) {
    logger.warn({ err }, 'knowledge base seeding failed');
    base.warnings.push(`Best-practice references unavailable: ${err.message}`);
  }

  const model =
    env.AI_PROVIDER === 'mock'
      ? 'mock'
      : selected.length > LARGE_PR_FILES
        ? env.OPENAI_CHAT_MODEL_LARGE
        : settings.getSettings().chatModel;

  const fileReviews = await mapLimit(selected, FILE_CONCURRENCY, (file) =>
    reviewFile({ repo, pull, headSha: diff.headSha, file, model, warnings: base.warnings }),
  );
  const comments = fileReviews
    .flatMap((r) => r.comments)
    .sort((a, b) => rank(b) - rank(a) || a.file.localeCompare(b.file) || a.line - b.line);

  const overall = await llm.completeJSON({
    kind: 'summary',
    model,
    maxTokens: 800,
    messages: buildSummaryPrompt({ repo, pull, fileReviews }),
    meta: {
      fileCount: fileReviews.length,
      commentCount: comments.length,
      topTitles: comments.slice(0, 5).map((c) => c.title),
    },
  });

  const sum = (key) => fileReviews.reduce((n, r) => n + r[key], 0);
  const risks = [overall.data.overallRisk, riskFloor(comments)];
  return {
    ...base,
    model,
    summary: overall.data.summary,
    overallRisk: RISKS[Math.max(...risks.map((r) => RISKS.indexOf(r)))],
    topIssues: overall.data.topIssues || [],
    comments,
    metrics: {
      filesAnalyzed: fileReviews.length,
      tokensIn: sum('tokensIn') + overall.tokensIn,
      tokensOut: sum('tokensOut') + overall.tokensOut,
      cacheHits: sum('cacheHits') + (overall.cacheHit ? 1 : 0),
    },
  };
}

/** Execute a queued review. Failures are recorded on the row, then re-thrown. */
async function runReview(id) {
  const review = getReview(id);
  const started = Date.now();
  getDb().prepare(`UPDATE reviews SET status = 'running' WHERE id = ?`).run(id);
  try {
    const repo = repoService.getRepoById(review.repoId);
    const r = await analyze(repo, review.prNumber);
    getDb()
      .prepare(
        `UPDATE reviews SET status = 'completed', head_sha = @headSha, model = @model, summary = @summary,
           overall_risk = @overallRisk, result_json = @result, metrics_json = @metrics, completed_at = @ts
         WHERE id = @id`,
      )
      .run({
        id,
        headSha: r.headSha,
        model: r.model,
        summary: r.summary,
        overallRisk: r.overallRisk,
        result: JSON.stringify({
          comments: r.comments,
          topIssues: r.topIssues,
          skippedFiles: r.skippedFiles,
          warnings: r.warnings,
        }),
        metrics: JSON.stringify({ ...r.metrics, latencyMs: Date.now() - started }),
        ts: nowIso(),
      });
  } catch (err) {
    failReview(id, err.message);
    throw err;
  }

  const row = getDb().prepare('SELECT auto_post FROM reviews WHERE id = ?').get(id);
  if (row?.auto_post) {
    // postToGithub records its own failure; the review itself still succeeded.
    await postToGithub(id).catch((err) => logger.error({ err, reviewId: id }, 'auto-post failed'));
  }
  return getReview(id);
}

/** Publish a completed review to its PR. Repeat calls return the first result. */
async function postToGithub(id) {
  const review = getReview(id);
  if (review.status !== 'completed') {
    throw createError(409, 'Only completed reviews can be posted', { code: 'REVIEW_NOT_READY' });
  }
  if (review.postedCommentIds) return { postedCommentIds: review.postedCommentIds };
  if (!env.GITHUB_TOKEN) {
    throw recordPostError(
      id,
      createError(503, 'GITHUB_TOKEN is not set; cannot post to GitHub', {
        code: 'GITHUB_NOT_CONFIGURED',
      }),
    );
  }

  // Claim first so that concurrent clicks cannot post twice.
  const db = getDb();
  const claimed = db
    .prepare(
      'UPDATE reviews SET posted_at = ?, post_error = NULL WHERE id = ? AND posted_at IS NULL',
    )
    .run(nowIso(), id).changes;
  if (!claimed) {
    throw createError(409, 'This review is already being posted', { code: 'POST_IN_PROGRESS' });
  }

  const repo = repoService.getRepoById(review.repoId);
  let posted;
  try {
    posted = await github.postReviewComments(
      repo.owner,
      repo.name,
      review.prNumber,
      toGithubReview(review),
    );
  } catch (err) {
    db.prepare('UPDATE reviews SET posted_at = NULL WHERE id = ?').run(id);
    throw recordPostError(id, err);
  }

  let postedCommentIds = [];
  try {
    postedCommentIds = await github.listReviewCommentIds(
      repo.owner,
      repo.name,
      review.prNumber,
      posted.id,
    );
  } catch (err) {
    // Already published: never report failure here, or a retry would duplicate it.
    logger.warn({ err, reviewId: id }, 'posted, but could not read comment ids');
  }
  db.prepare('UPDATE reviews SET posted_ids_json = ? WHERE id = ?').run(
    JSON.stringify(postedCommentIds),
    id,
  );
  return { postedCommentIds, htmlUrl: posted.htmlUrl };
}

function recordPostError(id, err) {
  getDb().prepare('UPDATE reviews SET post_error = ? WHERE id = ?').run(err.message, id);
  return err;
}

module.exports = {
  createReview,
  replayReview,
  runReview,
  getReview,
  listReviews,
  deleteReview,
  findWebhookReview,
  getStats,
  postToGithub,
  failReview,
};
