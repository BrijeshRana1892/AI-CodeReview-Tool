# AI Code Review Tool

Reviews GitHub pull requests with a retrieval-augmented LLM pipeline. It produces structured findings with severity, category, confidence and references, shows them on the diff, and can post them back to the pull request, by hand or automatically through a webhook.

## Try it without any keys

```bash
npm install
AI_PROVIDER=mock REDIS_URL= npm run dev
```

Open http://localhost:5173, add a public repository, index it, and review a pull request. In this mode findings come from a few built-in rules, not an AI model. They are labelled `[mock]`.

## Run it for real

```bash
cp .env.example .env      # set OPENAI_API_KEY and GITHUB_TOKEN
docker compose up --build
```

| Variable                | Needed for                                                                     |
| ----------------------- | ------------------------------------------------------------------------------ |
| `OPENAI_API_KEY`        | Reviews and indexing                                                           |
| `GITHUB_TOKEN`          | Posting reviews, private repositories, and GitHub's higher rate limit          |
| `GITHUB_WEBHOOK_SECRET` | Automatic reviews                                                              |
| `PINECONE_API_KEY`      | Optional. Without it, vectors are stored in SQLite and searched by brute force |

`.env.example` documents the rest. To run without Docker, start Redis and use `npm run dev`. With `REDIS_URL=` left empty the app uses an in-memory queue and no cache.

Production-like stack on http://localhost:8080:

```bash
docker compose -f docker-compose.prod.yml up --build
```

The app has no login. Read [SECURITY.md](./SECURITY.md) before exposing it.

## Automatic reviews

1. Expose the backend with a tunnel, for example `cloudflared tunnel --url http://localhost:3001`, or relay with `npx smee-client --url https://smee.io/<channel> --target http://localhost:3001/api/webhooks/github`.
2. In the GitHub repository, open Settings → Webhooks → Add webhook:
   - Payload URL: `https://<tunnel>/api/webhooks/github`
   - Content type: `application/json`
   - Secret: the value of `GITHUB_WEBHOOK_SECRET`
   - Events: only “Pull requests”
3. Add the repository in the app.

Opening, reopening or pushing to a pull request now starts a review and posts it. Each commit is reviewed once. You can turn off automatic reviews, or only the posting, on the Settings page.

## How it works

```mermaid
flowchart LR
  UI[React UI] -->|REST| API[Express API]
  GH[GitHub] -->|webhook, HMAC| API
  API --> Q[[BullMQ on Redis]]
  Q --> IW[Index worker]
  Q --> RW[Review worker]
  IW -->|tree, files| GH
  IW -->|chunk, embed| V[(Pinecone or SQLite)]
  RW -->|diff| GH
  RW -->|retrieve| V
  RW -->|prompt, JSON| LLM[OpenAI]
  RW -->|result| DB[(SQLite)]
  RW -->|post review| GH
```

**Indexing.** JavaScript, TypeScript and Python files are parsed with tree-sitter and split along function and class boundaries (about 500 tokens each). Oversized functions fall back to overlapping line windows. Each repository gets its own vector namespace.

**Retrieval.** For each changed file, the diff and its surroundings are embedded and matched against the rest of the repository and a small set of best-practice notes (OWASP, React, Node.js, Python). Maximal marginal relevance removes near-duplicates.

**Review.** Files are reviewed in parallel, each with a line-numbered diff, nearby code and the retrieved context. Output is validated against a JSON schema, with one repair attempt; if that fails, the review is marked failed. Citations to material the model was not shown are dropped. A final call summarizes the findings, and the overall risk can never be lower than the worst finding implies.

**Posting.** Findings on lines in the diff become inline comments. GitHub rejects other lines, so those go in the review body. A review is posted at most once.

**Caching.** Redis caches GitHub responses, embeddings, retrieval results and validated model output, so repeating a review of the same commit costs no tokens.

### Limits

- 25 files per review and 500 files per index by default (`MAX_REVIEW_FILES`, `MAX_INDEX_FILES`). Skipped files are listed on the review.
- About 4,000 diff tokens per file. Longer diffs are cut and marked as truncated in the prompt.
- Lockfiles, generated files, deletions and binary files are skipped.

## API

All routes are under `/api`. Errors have the shape `{ "error": { "code", "message", "details"? } }`.

| Method and path                                                 | Purpose                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| `GET /health`, `GET /health/deep`                               | Liveness; status of each dependency                            |
| `POST /repos`, `GET /repos`                                     | Track a repository; list them                                  |
| `GET /repos/:id`, `DELETE /repos/:id`                           | Read; remove, including its vectors                            |
| `POST /repos/:id/index`                                         | Start indexing                                                 |
| `GET /repos/:id/index/status`                                   | Indexing progress                                              |
| `GET /repos/:id/pulls[/:number[/diff]]`                         | Pull requests and diffs                                        |
| `POST /reviews`                                                 | Start a review: `{ repoId, prNumber, mode? }` (`async`/`sync`) |
| `GET /reviews?repoId=&prNumber=&limit=`                         | List reviews, newest first                                     |
| `GET /reviews/stats`                                            | Dashboard totals                                               |
| `GET /reviews/:id`, `DELETE /reviews/:id`                       | Read or delete a review                                        |
| `POST /reviews/:id/post-to-github`                              | Publish to the pull request                                    |
| `GET /settings`, `PUT /settings`                                | Model and webhook behaviour                                    |
| `POST /webhooks/github`                                         | GitHub webhook receiver                                        |
| `/debug/queue`, `/debug/cache/:key`, `/debug/replay-review/:id` | Development only                                               |

## Development

| Command                             | What it does                                                 |
| ----------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                       | Backend on :3001 and frontend on :5173                       |
| `npm test`, `npm run test:coverage` | Unit and integration tests, with coverage thresholds         |
| `npm run test:e2e`                  | Playwright demo flow against a fake GitHub and the mock AI   |
| `npm run test:redis -w backend`     | Queue tests against a real Redis (`TEST_REDIS_URL`)          |
| `npm run lint`, `npm run format`    | ESLint, Prettier                                             |
| `npm run seed:kb`                   | Re-seed the best-practice notes (otherwise done on demand)   |
| `npm run worker -w backend`         | Separate worker process; set `RUN_WORKERS=false` for the API |

CI runs lint, tests, end-to-end tests and image builds. Pushing a `v*` tag publishes images to GHCR.

The original design document is [PLAN.md](./PLAN.md).

## Roadmap

- GitHub App installation instead of a personal access token
- More LLM providers behind the interface in `backend/src/services/ai`
- Authentication and multiple users
- More languages for syntax-aware chunking

## License

[MIT](./LICENSE)
