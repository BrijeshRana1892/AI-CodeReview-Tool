'use strict';

const { Octokit } = require('@octokit/rest');
const createError = require('http-errors');
const parseDiff = require('parse-diff');
const env = require('../config/env');
const logger = require('../config/logger');
const cache = require('./cache.service');

const TTL_PR_META = 5 * 60;
const TTL_DIFF = 24 * 60 * 60;
const TTL_FILE = 24 * 60 * 60;
const TTL_PR_LIST = 60;

let octokit;

// Delegating fetch so tests can stub `global.fetch` after Octokit is built.
const fetchProxy = (...args) => globalThis.fetch(...args);

function client() {
  if (!octokit) {
    octokit = new Octokit({
      auth: env.GITHUB_TOKEN || undefined,
      baseUrl: env.GITHUB_API_BASE,
      userAgent: 'acr-backend/0.1',
      request: { fetch: fetchProxy, retries: env.NODE_ENV === 'test' ? 0 : 2 },
    });
  }
  return octokit;
}

function wrap(err) {
  const status = err?.status;
  if (typeof status === 'number' && status >= 400) {
    const code =
      status === 404
        ? 'GITHUB_NOT_FOUND'
        : status === 401 || status === 403
          ? 'GITHUB_AUTH'
          : status === 429
            ? 'GITHUB_RATE_LIMITED'
            : 'GITHUB_ERROR';
    return createError(status, err.message || 'GitHub request failed', { code });
  }
  return err;
}

async function getRepo(owner, name) {
  try {
    const res = await client().repos.get({ owner, repo: name });
    return res.data;
  } catch (err) {
    throw wrap(err);
  }
}

async function listPulls(owner, name, { state = 'open', page = 1, perPage = 30 } = {}) {
  const key = `acr:gh:pulls:${owner}/${name}:${state}:${page}:${perPage}`;
  return cache.getOrSet(key, TTL_PR_LIST, async () => {
    try {
      const res = await client().pulls.list({
        owner,
        repo: name,
        state,
        page,
        per_page: perPage,
        sort: 'updated',
        direction: 'desc',
      });
      return res.data.map(shapePull);
    } catch (err) {
      throw wrap(err);
    }
  });
}

async function getPull(owner, name, number) {
  const key = `acr:gh:pr:${owner}/${name}#${number}`;
  return cache.getOrSet(key, TTL_PR_META, async () => {
    try {
      const res = await client().pulls.get({ owner, repo: name, pull_number: number });
      return shapePull(res.data);
    } catch (err) {
      throw wrap(err);
    }
  });
}

// Drop cached PR metadata so the next read sees the current head SHA.
async function invalidatePull(owner, name, number) {
  await cache.del(`acr:gh:pr:${owner}/${name}#${number}`);
}

async function getPullDiff(owner, name, number) {
  const pr = await getPull(owner, name, number);
  const sha = pr.head.sha;
  const key = `acr:gh:diff:${owner}/${name}#${number}@${sha}`;
  return cache.getOrSet(key, TTL_DIFF, async () => {
    try {
      const res = await client().request('GET /repos/{owner}/{repo}/pulls/{pull_number}', {
        owner,
        repo: name,
        pull_number: number,
        headers: { accept: 'application/vnd.github.v3.diff' },
      });
      const raw = typeof res.data === 'string' ? res.data : String(res.data);
      const parsed = parseDiff(raw);
      return {
        headSha: sha,
        raw,
        files: parsed.map((f) => ({
          from: f.from,
          to: f.to,
          additions: f.additions,
          deletions: f.deletions,
          chunks: f.chunks,
        })),
      };
    } catch (err) {
      throw wrap(err);
    }
  });
}

async function getFileContent(owner, name, filePath, ref) {
  const key = `acr:gh:file:${owner}/${name}:${ref}:${filePath}`;
  return cache.getOrSet(key, TTL_FILE, async () => {
    try {
      const res = await client().repos.getContent({ owner, repo: name, path: filePath, ref });
      if (Array.isArray(res.data)) {
        throw createError(400, 'Path is a directory, not a file', { code: 'GITHUB_NOT_FILE' });
      }
      const data = res.data;
      if (data.type !== 'file') {
        throw createError(400, 'Unsupported content type', { code: 'GITHUB_NOT_FILE' });
      }
      const content = Buffer.from(data.content, data.encoding || 'base64').toString('utf8');
      return { path: filePath, sha: data.sha, size: data.size, content };
    } catch (err) {
      if (err.status === 404) {
        return null;
      }
      throw wrap(err);
    }
  });
}

// Resolve a branch to its commit and list every blob in the tree.
async function getTree(owner, name, branch) {
  try {
    const ref = await client().repos.getBranch({ owner, repo: name, branch });
    const commitSha = ref.data.commit.sha;
    const res = await client().git.getTree({
      owner,
      repo: name,
      tree_sha: commitSha,
      recursive: '1',
    });
    if (res.data.truncated) {
      logger.warn({ repo: `${owner}/${name}` }, 'github tree truncated — index will be partial');
    }
    return {
      commitSha,
      files: res.data.tree
        .filter((e) => e.type === 'blob')
        .map((e) => ({ path: e.path, size: e.size ?? 0 })),
    };
  } catch (err) {
    throw wrap(err);
  }
}

async function postReviewComments(owner, name, number, { summary, commitId, comments = [] }) {
  try {
    const res = await client().pulls.createReview({
      owner,
      repo: name,
      pull_number: number,
      commit_id: commitId,
      event: 'COMMENT',
      body: summary,
      comments: comments.map((c) => ({
        path: c.path,
        line: c.line,
        side: 'RIGHT',
        body: c.body,
      })),
    });
    return { id: res.data.id, htmlUrl: res.data.html_url };
  } catch (err) {
    throw wrap(err);
  }
}

async function listReviewCommentIds(owner, name, number, reviewId) {
  try {
    const res = await client().pulls.listCommentsForReview({
      owner,
      repo: name,
      pull_number: number,
      review_id: reviewId,
      per_page: 100,
    });
    return res.data.map((c) => c.id);
  } catch (err) {
    throw wrap(err);
  }
}

async function ping() {
  try {
    await client().rateLimit.get();
    return 'ok';
  } catch {
    return 'down';
  }
}

function shapePull(p) {
  return {
    number: p.number,
    title: p.title,
    state: p.state,
    draft: p.draft,
    user: p.user ? { login: p.user.login, avatarUrl: p.user.avatar_url } : null,
    head: { sha: p.head.sha, ref: p.head.ref },
    base: { sha: p.base.sha, ref: p.base.ref },
    body: p.body,
    htmlUrl: p.html_url,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    mergedAt: p.merged_at,
    closedAt: p.closed_at,
    commits: p.commits,
    additions: p.additions,
    deletions: p.deletions,
    changedFiles: p.changed_files,
  };
}

function resetForTests() {
  octokit = undefined;
}

module.exports = {
  getRepo,
  listPulls,
  getPull,
  invalidatePull,
  getPullDiff,
  getTree,
  getFileContent,
  postReviewComments,
  listReviewCommentIds,
  ping,
  resetForTests,
};
