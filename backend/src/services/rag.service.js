'use strict';

const cache = require('./cache.service');
const github = require('./github.service');
const repoService = require('./repo.service');
const vectors = require('./vectorstore.service');
const env = require('../config/env');
const logger = require('../config/logger');
const { chunkCode } = require('./chunker.service');
const { embedTexts } = require('./embed.service');
const { detectLanguage, isGenerated } = require('../utils/files');
const { truncateLines } = require('../utils/tokens');
const { mapLimit } = require('../utils/async');
const { sha256 } = require('../utils/hash');

const MAX_FILE_BYTES = 200_000;
const REPO_TOP_K = 8;
const KB_TOP_K = 4;
const FINAL_K = 10;
const MMR_LAMBDA = 0.5;
const QUERY_TOKENS = 2000;
const TTL_RETRIEVE = 60 * 60;
const FILE_BATCH = 20;

/** Maximal marginal relevance: balance similarity to the query against redundancy. */
function mmr(candidates, k, lambda = MMR_LAMBDA) {
  const pool = [...candidates];
  const picked = [];
  while (picked.length < k && pool.length) {
    let best = 0;
    let bestScore = -Infinity;
    pool.forEach((c, i) => {
      const redundancy = picked.length
        ? Math.max(...picked.map((p) => vectors.cosine(c.values, p.values)))
        : 0;
      const score = lambda * c.score - (1 - lambda) * redundancy;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    picked.push(pool.splice(best, 1)[0]);
  }
  return picked;
}

/** Index a repo's default branch into its own namespace, replacing the old index. */
async function indexRepo(repoId) {
  const repo = repoService.getRepoById(repoId);
  const namespace = vectors.repoNamespace(repoId);
  const progress = (pct) => repoService.updateIndexStatus(repoId, { progress: pct });

  repoService.updateIndexStatus(repoId, { status: 'running', progress: 0, error: null });
  try {
    const { commitSha, files } = await github.getTree(repo.owner, repo.name, repo.defaultBranch);
    const eligible = files.filter(
      (f) =>
        detectLanguage(f.path) && !isGenerated(f.path) && f.size > 0 && f.size <= MAX_FILE_BYTES,
    );
    if (eligible.length > env.MAX_INDEX_FILES) {
      logger.warn(
        { repo: repo.fullName, eligible: eligible.length, cap: env.MAX_INDEX_FILES },
        'file cap reached — index will be partial',
      );
    }
    const selected = eligible.slice(0, env.MAX_INDEX_FILES);
    await vectors.deleteNamespace(namespace);
    progress(5);

    let chunkCount = 0;
    for (let i = 0; i < selected.length; i += FILE_BATCH) {
      const batch = selected.slice(i, i + FILE_BATCH);
      const chunks = (
        await mapLimit(batch, 8, async ({ path }) => {
          const file = await github.getFileContent(repo.owner, repo.name, path, commitSha);
          return file ? chunkCode({ path, content: file.content }) : [];
        })
      ).flat();

      if (chunks.length) {
        const { vectors: values } = await embedTexts(chunks.map((c) => c.embedText));
        const createdAt = new Date().toISOString();
        await vectors.upsert(
          namespace,
          chunks.map((c, j) => ({
            // Hash the path: Pinecone ids must be ASCII and at most 512 characters.
            id: `file:${sha256(c.path).slice(0, 24)}:lines:${c.startLine}-${c.endLine}`,
            values: values[j],
            metadata: {
              repoId,
              path: c.path,
              language: c.language,
              startLine: c.startLine,
              endLine: c.endLine,
              commitSha,
              symbolKinds: c.symbolKinds,
              chunkHash: sha256(c.text),
              tokenCount: c.tokenCount,
              text: c.text.slice(0, 8000), // stay well under Pinecone's 40 KB metadata cap
              createdAt,
            },
          })),
        );
        chunkCount += chunks.length;
      }
      // Throws if the repo was deleted meanwhile, which stops the job.
      progress(5 + Math.round((90 * Math.min(i + FILE_BATCH, selected.length)) / selected.length));
    }

    return repoService.updateIndexStatus(repoId, {
      status: 'done',
      progress: 100,
      chunkCount,
      indexedSha: commitSha,
    });
  } catch (err) {
    try {
      repoService.updateIndexStatus(repoId, { status: 'failed', error: err.message });
    } catch {
      // The repo was deleted while indexing: remove whatever was written.
      await vectors.deleteNamespace(namespace);
    }
    throw err;
  }
}

/** Retrieve repo chunks and best-practice docs relevant to one changed file. */
async function retrieve({ repo, path, queryText }) {
  const query = truncateLines(queryText, QUERY_TOKENS).text;
  // The indexed commit is part of the key, so a re-index never serves stale chunks.
  const scope = [repo.id, repo.indexedSha, repo.chunkCount, vectors.repoNamespace(repo.id), path];
  const key = `acr:rag:retrieve:${sha256(JSON.stringify([scope, query]))}:${FINAL_K}`;
  const cached = await cache.getJSON(key);
  if (cached) return { ...cached, cacheHits: 1 };

  const { vectors: embedded, cacheHits } = await embedTexts([query]);
  const vector = embedded[0];
  const [repoHits, kbHits] = await Promise.all([
    vectors.query(vectors.repoNamespace(repo.id), { vector, topK: REPO_TOP_K, excludePath: path }),
    vectors.query(vectors.KB_NAMESPACE, { vector, topK: KB_TOP_K }),
  ]);
  const ranked = mmr(
    [
      ...repoHits.map((h) => ({ ...h, kind: 'repo' })),
      ...kbHits.map((h) => ({ ...h, kind: 'kb' })),
    ],
    FINAL_K,
  );
  const result = {
    repoChunks: ranked
      .filter((h) => h.kind === 'repo')
      .map(({ score, metadata: m }) => ({
        path: m.path,
        language: m.language,
        startLine: m.startLine,
        endLine: m.endLine,
        text: m.text,
        score,
      })),
    kbDocs: ranked
      .filter((h) => h.kind === 'kb')
      .map(({ score, metadata: m }) => ({
        docId: m.docId,
        ruleId: m.ruleId,
        title: m.title,
        source: m.source,
        url: m.url,
        text: m.text,
        score,
      })),
  };
  await cache.setJSON(key, result, TTL_RETRIEVE);
  return { ...result, cacheHits };
}

module.exports = { indexRepo, retrieve, mmr };
