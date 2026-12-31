'use strict';

const env = require('../config/env');
const logger = require('../config/logger');
const { getDb } = require('../config/db');

const UPSERT_BATCH = 100;

// Mock and OpenAI vectors are not comparable, so they never share a namespace.
const prefix = env.AI_PROVIDER === 'mock' ? 'mock:' : '';
const repoNamespace = (repoId) => `${prefix}repo:${repoId}`;
const KB_NAMESPACE = `${prefix}kb:best-practices`;

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// --- sqlite: brute-force cosine; fine for the few thousand chunks we index ---
const sqliteStore = {
  async upsert(namespace, records) {
    const db = getDb();
    const stmt = db.prepare(
      'INSERT OR REPLACE INTO vectors (namespace, id, embedding, metadata) VALUES (?, ?, ?, ?)',
    );
    db.transaction(() => {
      for (const r of records) {
        const blob = Buffer.from(new Float32Array(r.values).buffer);
        stmt.run(namespace, r.id, blob, JSON.stringify(r.metadata));
      }
    })();
  },

  async query(namespace, { vector, topK, excludePath }) {
    const hits = [];
    const rows = getDb()
      .prepare('SELECT id, embedding, metadata FROM vectors WHERE namespace = ?')
      .iterate(namespace);
    for (const row of rows) {
      const metadata = JSON.parse(row.metadata);
      if (excludePath && metadata.path === excludePath) continue;
      // Copy: a Buffer slice is not guaranteed to be 4-byte aligned.
      const bytes = Uint8Array.from(row.embedding);
      const values = new Float32Array(bytes.buffer);
      if (values.length !== vector.length) continue;
      hits.push({ id: row.id, score: cosine(vector, values), values, metadata });
      if (hits.length > topK * 8) {
        hits.sort((a, b) => b.score - a.score);
        hits.length = topK;
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, topK);
  },

  async deleteNamespace(namespace) {
    getDb().prepare('DELETE FROM vectors WHERE namespace = ?').run(namespace);
  },
};

// --- pinecone ---
let indexPromise;

async function openIndex() {
  const { Pinecone } = require('@pinecone-database/pinecone');
  const pc = new Pinecone({ apiKey: env.PINECONE_API_KEY });
  const { indexes = [] } = await pc.listIndexes();
  if (!indexes.some((i) => i.name === env.PINECONE_INDEX)) {
    logger.info({ index: env.PINECONE_INDEX }, 'creating pinecone index');
    await pc.createIndex({
      name: env.PINECONE_INDEX,
      dimension: /3-large/.test(env.OPENAI_EMBED_MODEL) ? 3072 : 1536,
      metric: 'cosine',
      spec: { serverless: { cloud: env.PINECONE_CLOUD, region: env.PINECONE_REGION } },
      suppressConflicts: true,
      waitUntilReady: true,
    });
  }
  return pc.index(env.PINECONE_INDEX);
}

function getIndex() {
  if (!indexPromise) {
    indexPromise = openIndex().catch((err) => {
      indexPromise = undefined; // allow a retry on the next call
      throw err;
    });
  }
  return indexPromise;
}

const pineconeStore = {
  async upsert(namespace, records) {
    const ns = (await getIndex()).namespace(namespace);
    for (let i = 0; i < records.length; i += UPSERT_BATCH) {
      await ns.upsert(records.slice(i, i + UPSERT_BATCH)); // SDK retries 429/5xx
    }
  },

  async query(namespace, { vector, topK, excludePath }) {
    const res = await (await getIndex()).namespace(namespace).query({
      vector,
      topK,
      includeValues: true,
      includeMetadata: true,
      ...(excludePath ? { filter: { path: { $ne: excludePath } } } : {}),
    });
    return res.matches.map((m) => ({
      id: m.id,
      score: m.score ?? 0,
      values: m.values,
      metadata: m.metadata,
    }));
  },

  async deleteNamespace(namespace) {
    try {
      await (await getIndex()).namespace(namespace).deleteAll();
    } catch (err) {
      // Deleting a namespace that was never written returns 404.
      if (err.name !== 'PineconeNotFoundError') throw err;
    }
  },

  async ping() {
    if (!env.PINECONE_API_KEY) return 'skipped';
    try {
      await (await getIndex()).describeIndexStats();
      return 'ok';
    } catch {
      return 'down';
    }
  },
};

const store = () => (env.VECTOR_STORE === 'pinecone' ? pineconeStore : sqliteStore);

module.exports = {
  repoNamespace,
  KB_NAMESPACE,
  cosine,
  upsert: (...args) => store().upsert(...args),
  query: (...args) => store().query(...args),
  deleteNamespace: (...args) => store().deleteNamespace(...args),
  ping: pineconeStore.ping,
};
