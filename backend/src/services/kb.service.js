'use strict';

const docs = require('../kb/best-practices.json');
const env = require('../config/env');
const logger = require('../config/logger');
const settings = require('./settings.service');
const vectors = require('./vectorstore.service');
const { embedTexts } = require('./embed.service');
const { sha256 } = require('../utils/hash');

const markerKey = `kb:${env.VECTOR_STORE}:${vectors.KB_NAMESPACE}`;
const fingerprint = sha256(JSON.stringify([env.OPENAI_EMBED_MODEL, env.PINECONE_INDEX, docs]));

let inFlight;

async function seed() {
  const { vectors: values } = await embedTexts(docs.map((d) => `${d.title}\n${d.text}`));
  await vectors.deleteNamespace(vectors.KB_NAMESPACE);
  await vectors.upsert(
    vectors.KB_NAMESPACE,
    docs.map((d, i) => ({ id: `kb:${d.docId}`, values: values[i], metadata: { ...d } })),
  );
  settings.setRaw(markerKey, fingerprint);
  logger.info({ docs: docs.length }, 'knowledge base seeded');
  return docs.length;
}

/** Seed the best-practice namespace once per content/model/store combination. */
async function ensureSeeded() {
  if (settings.getRaw(markerKey) === fingerprint) return;
  if (!inFlight) {
    inFlight = seed().finally(() => {
      inFlight = undefined;
    });
  }
  await inFlight;
}

module.exports = { seed, ensureSeeded };
