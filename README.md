# AI Code Review Tool

AI-powered code review for GitHub pull requests. RAG + LLM pipeline produces structured, cited, severity-tagged comments covering security, quality, design, best practices, and performance.

Architecture, API contract, Redis/Pinecone schemas, RAG design, and phase-by-phase plan live in [`PLAN.md`](./PLAN.md). Current status: **Phase 2 — GitHub integration**.

Phase 2 ships:
- `GitHubService` (Octokit) for repos, pulls, unified diffs, file content, review comments.
- Repo persistence in SQLite (`better-sqlite3`) with migrations under `backend/src/migrations`.
- Redis caching for PR metadata, diffs, and listings (5 min / 24 h / 1 min TTLs).
- REST: `POST/GET/DELETE /api/repos`, `GET /api/repos/:id`, `GET /api/repos/:id/pulls`,
  `GET /api/repos/:id/pulls/:num`, `GET /api/repos/:id/pulls/:num/diff`, `GET /api/repos/:id/index/status`.
- React UI: RepoManagerPage (add/list/remove), PullListPage (state filter, pagination),
  PullDetailPage with DiffViewer.
- Tests: backend 23 (unit + integration with stubbed `global.fetch`); frontend 13 (DiffViewer + RepoManagerPage + routing).

Phase 2 needs `GITHUB_TOKEN` (PAT with `public_repo` scope) to hit GitHub without rate-limit pain.

## Quickstart

```bash
git clone <repo>
cd "ai-code-review"
cp .env.example .env         # edit secrets later (Phase 2+)
docker compose up --build    # redis + backend:3001 + frontend:5173
```

Smoke-test:

```bash
curl -fsS http://localhost:3001/api/health
open http://localhost:5173
```

## Local development (without Docker)

```bash
npm install
npm run dev                  # runs backend + frontend concurrently
```

Backend: http://localhost:3001
Frontend: http://localhost:5173 (Vite proxies `/api` → backend)

Requires local Redis (`brew services start redis` or `docker run -p 6379:6379 redis:7-alpine`).

## Scripts

| Command                        | What it does                                    |
| ------------------------------ | ----------------------------------------------- |
| `npm run dev`                  | Run backend + frontend together                 |
| `npm test`                     | Run all workspace tests                         |
| `npm run lint`                 | Lint all workspaces                             |
| `npm run format`               | Prettier-format everything                      |
| `docker compose up --build`    | Full stack with Redis                           |
| `docker compose down -v`       | Tear down + remove volumes                      |

## Project layout

```
backend/   Express API, Redis, SQLite, RAG pipeline (Phase 3+)
frontend/  React + Vite + Tailwind UI
data/      Mounted volume for local SQLite file
PLAN.md    Full design doc
```

## Environment variables

See `.env.example`. Phase 1 needs none (defaults work). Phase 2 adds `GITHUB_TOKEN`; Phase 3 adds `OPENAI_API_KEY` + `PINECONE_API_KEY`.

## Testing

Backend: Jest + supertest. Frontend: Vitest + React Testing Library. CI runs on every push (see `.github/workflows/ci.yml`).

## Roadmap / future improvements

- GitHub App install flow (v1 uses PAT + webhook secret).
- Multi-LLM provider support (OpenAI interface already abstracted — add Anthropic, local Ollama).
- Playwright E2E (Phase 6).
- Multi-tenant auth.
- Auto-fix PRs (suggest commits, not just comments).
