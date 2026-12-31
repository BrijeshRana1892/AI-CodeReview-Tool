# Contributing

1. Install Node 20 or later and run `npm install`.
2. Start the app without any keys or services:
   `AI_PROVIDER=mock REDIS_URL= npm run dev`
3. Make the change, with tests.
4. Before opening a pull request, run:

```bash
npm run lint
npm run test:coverage
npm run test:e2e        # first time: npx playwright install chromium
```

If you touch `backend/src/queues`, also run the queue tests against a real Redis:

```bash
TEST_REDIS_URL=redis://127.0.0.1:6379 npm run test:redis -w backend
```

## Conventions

- Routes validate input with zod and call services. Services hold the logic.
- Errors are created with `http-errors` and a stable `code`.
- Never edit a migration that has shipped. Add a new numbered file in `backend/src/migrations`.
- Tests make no network calls. GitHub is stubbed by `tests/fixtures/githubServer.js`.
- A prompt change updates the golden snapshot. Review that diff like code.
