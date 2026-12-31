'use strict';

// Force a re-seed of the best-practice knowledge base.
// Reviews seed it on demand, so this is only needed to refresh it by hand.
const redis = require('../src/config/redis');
const db = require('../src/config/db');
const kb = require('../src/services/kb.service');

async function main() {
  await redis.connect();
  db.initSchema();
  const count = await kb.seed();
  console.warn(`Seeded ${count} knowledge-base documents.`);
}

main()
  .catch((err) => {
    console.error(`Seeding failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await redis.close();
    db.close();
  });
