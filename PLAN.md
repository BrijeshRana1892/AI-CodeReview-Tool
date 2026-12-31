# AI-Powered Code Review Tool — Implementation Plan

Status: **Phases 1–6 implemented.** See README.md for current behaviour. Differences from this plan:

- No LangChain: the pipeline calls the OpenAI and Pinecone SDKs directly.
- Added offline modes: mock AI provider, SQLite vector store, in-memory queue.
- API keys are not editable in the UI, because the API has no authentication.
- Index progress lives in SQLite, not in `acr:index:status:*`.
- The production stack is a separate file, `docker-compose.prod.yml`, not a compose profile.
- Not done: latency and cost benchmarks (§6.7), demo GIF, `v1.0.0` tag.

Owner: rbrijesh1892@gmail.com
Last updated: 2026-12-31

---

## 0. Goals & Non-Goals

### Goals
- Analyze GitHub pull requests using RAG + LLM.
- Produce structured review comments: code quality, security, design patterns, best practices.
- Live demo: connect a repo → open a PR → tool posts an AI review within seconds.
- Showcase RAG pipeline, full-stack, system design, DevOps.

### Non-Goals (v1)
- Multi-tenant auth / user accounts (single-user demo mode).
- Support for non-GitHub VCS (GitLab, Bitbucket).
- Auto-fix PRs (we only comment; no code patches).
- Languages beyond JavaScript/TypeScript/Python in v1 (extendable later).

---

## 1. High-Level Architecture

```
┌───────────────────────── React Frontend (Vite + Tailwind) ─────────────────────────┐
│  Dashboard   │   Repo Manager   │   PR List   │   PR Review Detail   │   Settings   │
└──────────────────────────────────┬─────────────────────────────────────────────────┘
                                   │ REST /api/*
┌──────────────────────────────────┴─────────────────────────────────────────────────┐
│                        Node.js + Express API (backend)                              │
│                                                                                     │
│   ┌─────────────┐  ┌─────────────┐  ┌───────────────┐  ┌──────────────────────┐    │
│   │ Repo/PR     │  │ Review      │  │ Webhook       │  │ Index/Embed          │    │
│   │ Controller  │  │ Controller  │  │ Controller    │  │ Controller           │    │
│   └──────┬──────┘  └──────┬──────┘  └──────┬────────┘  └──────────┬───────────┘    │
│          │                │                │                      │                 │
│   ┌──────┴────────────────┴─────┐   ┌──────┴─────┐   ┌────────────┴──────────┐     │
│   │   GitHub Service (Octokit)  │   │ Queue      │   │ RAG Pipeline          │     │
│   │   - repos, PRs, diffs,      │   │ (BullMQ /  │   │ (LangChain.js)        │     │
│   │     comments, webhooks      │   │  Redis)    │   │ - chunk → embed       │     │
│   └─────────────┬───────────────┘   └──────┬─────┘   │ - retrieve → prompt   │     │
│                 │                          │         │ - parse JSON          │     │
│                 │                          │         └───────┬───────────────┘     │
│                 │                          │                 │                      │
│                 │                   ┌──────┴─────┐    ┌──────┴─────────┐            │
│                 │                   │ Redis      │    │ OpenAI API     │            │
│                 │                   │ (cache +   │    │ (embeddings +  │            │
│                 │                   │  queue +   │    │  chat)         │            │
│                 │                   │  rate lim) │    └────────────────┘            │
│                 │                   └────────────┘                                   │
│                 │                                                                    │
│          ┌──────┴───────┐                                                            │
│          │ GitHub REST  │                                   ┌────────────────────┐   │
│          │ + Webhooks   │                                   │ Pinecone           │   │
│          └──────────────┘                                   │ (vector store)     │   │
│                                                             └────────────────────┘   │
└────────────────────────────────────────────────────────────────────────────────────┘
```

### Request flows

**(A) Manual review** — user clicks "Review PR":
`Frontend → POST /api/reviews → ReviewController → enqueue job → worker pulls diff via GitHub → RAG pipeline → OpenAI → parse → persist result → frontend polls /api/reviews/:id`.

**(B) Webhook-triggered review** — PR opened/updated on GitHub:
`GitHub → POST /api/webhooks/github (HMAC verified) → enqueue job → same pipeline → post comments back to PR via GitHub API`.

**(C) Repo indexing** — one-time per repo (background):
`Frontend → POST /api/repos/:id/index → enqueue index job → clone tree via GitHub Contents API → chunk → embed → upsert into Pinecone namespace=repoId`.

---

## 2. Repository Layout (monorepo, npm workspaces)

```
ai-code-review/
├── PLAN.md
├── README.md
├── .env.example
├── .gitignore
├── .github/workflows/ci.yml
├── docker-compose.yml
├── package.json                       # workspaces: backend, frontend
├── backend/
│   ├── package.json
│   ├── Dockerfile
│   ├── jest.config.js
│   ├── src/
│   │   ├── index.js                   # express bootstrap
│   │   ├── config/                    # env + constants
│   │   ├── routes/                    # route registration
│   │   ├── controllers/               # http handlers
│   │   ├── services/
│   │   │   ├── github.service.js
│   │   │   ├── rag.service.js
│   │   │   ├── embed.service.js
│   │   │   ├── vectorstore.service.js
│   │   │   ├── cache.service.js
│   │   │   └── review.service.js
│   │   ├── workers/
│   │   │   ├── reviewWorker.js
│   │   │   └── indexWorker.js
│   │   ├── queues/
│   │   │   └── index.js               # BullMQ queues
│   │   ├── middleware/                # auth, error, rate-limit, hmac
│   │   ├── models/                    # sqlite/lowdb local persistence
│   │   ├── utils/
│   │   └── __mocks__/                 # openai, pinecone, github mocks
│   └── tests/
│       ├── unit/
│       ├── integration/
│       └── fixtures/
└── frontend/
    ├── package.json
    ├── Dockerfile
    ├── vite.config.js
    ├── tailwind.config.js
    ├── src/
    │   ├── main.jsx
    │   ├── App.jsx
    │   ├── api/                        # axios client
    │   ├── pages/
    │   ├── components/
    │   ├── hooks/
    │   └── lib/
    └── tests/
```

---

## 3. API Contract

Base URL: `http://localhost:3001/api` (dev).
All responses JSON. Errors: `{ "error": { "code": string, "message": string, "details"?: any } }`, HTTP status reflects the class (400/401/403/404/409/422/429/500).

### 3.1 Health
- `GET /api/health` → `200 { status: "ok", uptime, version }`
- `GET /api/health/deep` → checks Redis, Pinecone, OpenAI reachability. `200 { redis, pinecone, openai, github }`.

### 3.2 Repositories
- `POST /api/repos`
  - Request: `{ "owner": "acme", "name": "widgets", "installationToken"?: string }`
  - Response `201`: `{ id, owner, name, defaultBranch, indexStatus: "pending" }`
- `GET /api/repos` → `200 { items: Repo[] }`
- `GET /api/repos/:id` → `200 Repo`
- `DELETE /api/repos/:id` → `204`
- `POST /api/repos/:id/index` → `202 { jobId }` (enqueue indexing)
- `GET /api/repos/:id/index/status` → `200 { status: "pending"|"running"|"done"|"failed", progress: 0–100, error? }`

`Repo` shape:
```json
{
  "id": "uuid",
  "owner": "acme",
  "name": "widgets",
  "fullName": "acme/widgets",
  "defaultBranch": "main",
  "indexStatus": "done",
  "chunkCount": 1423,
  "createdAt": "2026-04-18T12:00:00Z",
  "updatedAt": "2026-04-18T12:05:00Z"
}
```

### 3.3 Pull Requests
- `GET /api/repos/:id/pulls?state=open|closed|all&page=1` → `200 { items: Pull[], page, total }`
- `GET /api/repos/:id/pulls/:number` → `200 Pull`
- `GET /api/repos/:id/pulls/:number/diff` → `200 { files: FileDiff[] }` (cached)

### 3.4 Reviews
- `POST /api/reviews`
  - Request: `{ "repoId": "uuid", "prNumber": 42, "mode": "sync"|"async" }` (`sync` only for tiny PRs; else 422).
  - Response `202`: `{ reviewId, jobId, status: "queued" }`
- `GET /api/reviews/:reviewId` → `200 Review`
- `GET /api/reviews?repoId=&prNumber=` → `200 { items: Review[] }`
- `POST /api/reviews/:reviewId/post-to-github` → `200 { postedCommentIds: number[] }` (pushes review to PR)
- `DELETE /api/reviews/:reviewId` → `204`

`Review` shape:
```json
{
  "id": "uuid",
  "repoId": "uuid",
  "prNumber": 42,
  "status": "queued|running|completed|failed",
  "summary": "string",
  "overallRisk": "low|medium|high",
  "comments": [
    {
      "id": "uuid",
      "file": "src/auth.js",
      "line": 42,
      "endLine": 45,
      "severity": "info|warning|error|critical",
      "category": "security|quality|design|best-practice|performance",
      "title": "Use parameterized query",
      "body": "string (markdown)",
      "suggestion": "string | null",
      "ruleId": "sec.sql-injection",
      "confidence": 0.87,
      "citations": [
        { "source": "repo:file", "file": "src/db.js", "lines": "10-30" },
        { "source": "rag:doc", "docId": "owasp-a03" }
      ]
    }
  ],
  "metrics": {
    "filesAnalyzed": 7,
    "tokensIn": 12034,
    "tokensOut": 1422,
    "latencyMs": 8450,
    "cacheHits": 3
  },
  "createdAt": "...",
  "completedAt": "..."
}
```

### 3.5 Webhooks
- `POST /api/webhooks/github`
  - Headers: `X-GitHub-Event`, `X-Hub-Signature-256` (HMAC-SHA256 of raw body with `GITHUB_WEBHOOK_SECRET`).
  - Events handled: `pull_request.opened`, `pull_request.synchronize`, `pull_request.reopened`, `ping`.
  - Response `202 { jobId }` on accept, `401` on bad signature, `204` on ignored event.

### 3.6 Admin/Debug (dev only, gated by `NODE_ENV !== 'production'`)
- `GET /api/debug/queue` → queue counts.
- `POST /api/debug/replay-review/:reviewId` → re-run with same inputs.
- `GET /api/debug/cache/:key` → inspect cached value.

### 3.7 Rate limiting
- Global: 60 req/min per IP (express-rate-limit, Redis store).
- `/api/reviews` POST: 10/min per IP (cost control).
- Webhook: unlimited (GitHub controls fan-in), but per-delivery idempotency via `X-GitHub-Delivery` header.

---

## 4. Redis — Keys, TTLs, Data Shapes

Namespace everything with prefix `acr:` (ai-code-review).

| Key pattern                               | Type   | TTL       | Purpose                                                |
|-------------------------------------------|--------|-----------|--------------------------------------------------------|
| `acr:gh:pr:{owner}/{repo}#{num}`          | string | 5 min     | Cached PR metadata JSON                                |
| `acr:gh:diff:{owner}/{repo}#{num}@{sha}`  | string | 24 h      | Cached unified diff per head SHA                       |
| `acr:gh:file:{owner}/{repo}:{sha}:{path}` | string | 24 h      | Cached file content at commit SHA                      |
| `acr:rag:embed:{sha256(text)}`            | string | 30 d      | Cached embedding vector (JSON float32 array)           |
| `acr:rag:retrieve:{sha256(query)}:{k}`    | string | 1 h       | Cached retrieval results (doc IDs + scores)            |
| `acr:llm:resp:{sha256(prompt+model)}`     | string | 7 d       | Cached LLM completion (cost saver; deterministic)      |
| `acr:review:{reviewId}`                   | hash   | 30 d      | Review status + result snapshot                        |
| `acr:job:idem:{xGithubDelivery}`          | string | 24 h      | Webhook idempotency marker                             |
| `acr:ratelimit:{ip}:{bucket}`             | string | window    | express-rate-limit buckets                             |
| `acr:index:status:{repoId}`               | hash   | until done| Indexing progress (pct, stage, error)                  |
| `bull:{queueName}:*`                      | various| BullMQ    | Queue internals (managed by BullMQ)                    |

Eviction policy: `allkeys-lru` in dev. Redact keys when logging (hash suffix only).

---

## 5. Pinecone Index Schema

### Index config
- Name: `acr-code-index`
- Dimension: `1536` (OpenAI `text-embedding-3-small`) — switchable to `3072` if we upgrade.
- Metric: `cosine`
- Cloud/region: `aws / us-east-1` (free tier)
- Pods: serverless.

### Namespaces
- One namespace per repo: `repo:{repoId}`. Isolates retrieval per repo, cheap deletion (`deleteAll(namespace)` on repo removal).
- Shared namespace `kb:best-practices` for curated rulebook docs (OWASP Top 10, Google style guide excerpts, React/Node best practices). Retrieval queries hit both `repo:{repoId}` and `kb:best-practices` and merge.

### Vector record
```json
{
  "id": "repo:{repoId}:file:{sha}:{path}:chunk:{i}",
  "values": [/* 1536 floats */],
  "metadata": {
    "repoId": "uuid",
    "path": "src/auth.js",
    "language": "javascript",
    "startLine": 1,
    "endLine": 80,
    "commitSha": "abc123",
    "symbolKinds": ["function:login", "class:AuthService"],
    "chunkHash": "sha256…",
    "tokenCount": 612,
    "createdAt": "2026-04-18T12:00:00Z"
  }
}
```

KB doc vector:
```json
{
  "id": "kb:owasp:a03:chunk:2",
  "metadata": {
    "source": "OWASP Top 10 2021",
    "ruleId": "sec.sql-injection",
    "category": "security",
    "url": "https://owasp.org/...",
    "title": "A03 Injection"
  }
}
```

### Upsert / query
- Upsert in batches of 100. Backoff on 429.
- Query: top-k = 8 per PR file; filter by `metadata.repoId` for repo namespace; no filter for KB.

---

## 6. RAG Pipeline Design

### 6.1 Chunking
- Code: AST-aware where possible (`tree-sitter` for JS/TS/Python). Fallback: line-window.
- Chunk sizes (tokens, measured with `tiktoken`):
  - Code: target 500 tokens, max 800, overlap 80.
  - Prose (KB docs): target 400, max 600, overlap 60.
- Never split a function body across chunks when AST permits; pad with import lines for context.
- Discard chunks < 40 tokens (noise).

### 6.2 Embedding
- Model: `text-embedding-3-small` (1536 dim, cheap).
- Batch size: 100 inputs / 8000 tokens, whichever hits first.
- Cache by `sha256(text)` in Redis (`acr:rag:embed:*`, 30d).
- Retries: exp backoff 3 attempts on 429/5xx.

### 6.3 Retrieval
For each changed file in a PR:
1. Build query text = patch hunks + surrounding context (±20 lines) from head SHA.
2. Embed query (reuse cache).
3. Query Pinecone:
   - `repo:{repoId}` namespace, top-k=8, filter `metadata.path != currentFile` (avoid self-retrieval).
   - `kb:best-practices` namespace, top-k=4.
4. Merge, MMR re-rank (λ=0.5) to reduce redundancy, cut to top-10.
5. Cache retrieval result 1h keyed on `sha256(query):k`.

### 6.4 Prompt template

System prompt (stable, cacheable):
```
You are a senior code reviewer. Review the provided pull-request diff
and output a JSON object matching the schema exactly. Be precise, cite
file+line ranges, and prefer actionable suggestions. Do not invent APIs.
If uncertain, set confidence < 0.6 and say so in the body.
Categories: security, quality, design, best-practice, performance.
Severities: info, warning, error, critical.
```

User prompt:
```
## Repo
{owner}/{repo} @ {headSha}

## PR #{number}: {title}
{description}

## Changed file: {path}
### Diff
{unifiedDiff}

### Head file (for context, ±20 lines around hunks)
{contextWindow}

## Retrieved repo context
{top-k repo chunks, each fenced with ```{lang}\n// {path}:{start}-{end}\n{code}```}

## Retrieved best-practice references
{top-k KB chunks, each with source + url}

## Output schema
{JSON Schema — see §6.5}
Respond with ONLY the JSON object. No prose outside JSON.
```

Model: `gpt-4o-mini` for cost; `gpt-4o` for large PRs (>10 files) or if `severity >= error` in a pre-pass.
Temperature: 0.2. Max tokens out: 2000 per file.

### 6.5 Output JSON Schema (strict)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["file", "comments"],
  "additionalProperties": false,
  "properties": {
    "file": { "type": "string" },
    "summary": { "type": "string", "maxLength": 800 },
    "overallRisk": { "enum": ["low", "medium", "high"] },
    "comments": {
      "type": "array",
      "maxItems": 25,
      "items": {
        "type": "object",
        "required": ["line", "severity", "category", "title", "body", "confidence"],
        "additionalProperties": false,
        "properties": {
          "line": { "type": "integer", "minimum": 1 },
          "endLine": { "type": "integer", "minimum": 1 },
          "severity": { "enum": ["info", "warning", "error", "critical"] },
          "category": { "enum": ["security", "quality", "design", "best-practice", "performance"] },
          "title": { "type": "string", "maxLength": 120 },
          "body": { "type": "string", "maxLength": 2000 },
          "suggestion": { "type": ["string", "null"], "maxLength": 1500 },
          "ruleId": { "type": "string" },
          "confidence": { "type": "number", "minimum": 0, "maximum": 1 },
          "citations": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "source": { "enum": ["repo:file", "rag:doc"] },
                "file": { "type": "string" },
                "lines": { "type": "string" },
                "docId": { "type": "string" },
                "url": { "type": "string" }
              }
            }
          }
        }
      }
    }
  }
}
```

Validated with `ajv` server-side. Malformed → one retry with schema reminder; second failure → mark review `failed` with diagnostic.

### 6.6 Aggregation
Per-PR review = concat of per-file results + a global summary pass (second LLM call) that takes all file summaries and produces `overallRisk` + top-N issues.

### 6.7 Cost/latency budget (target)
- 7-file PR: ~8s p50, ~15s p95. ≤ $0.03 OpenAI cost with cache-cold. ≤ $0.005 cache-warm.

---

## 7. Frontend Component Tree

```
App
├── Router
│   ├── /                         DashboardPage
│   │     ├── StatsCards (reviews run, repos indexed, avg latency)
│   │     ├── RecentReviewsTable
│   │     └── RepoHealthList
│   │
│   ├── /repos                    RepoManagerPage
│   │     ├── RepoList
│   │     │    └── RepoRow (indexStatus badge, actions)
│   │     ├── AddRepoDialog
│   │     └── IndexProgressDrawer
│   │
│   ├── /repos/:id/pulls          PullListPage
│   │     ├── PullFilters
│   │     └── PullTable
│   │
│   ├── /repos/:id/pulls/:num     PullDetailPage
│   │     ├── PullHeader
│   │     ├── DiffViewer
│   │     │    └── DiffFile
│   │     │         └── DiffHunk
│   │     ├── ReviewPanel
│   │     │    ├── RunReviewButton
│   │     │    ├── ReviewStatusBadge
│   │     │    ├── ReviewSummaryCard
│   │     │    └── CommentList
│   │     │         └── CommentCard (severity color, citations popover)
│   │     └── PostToGithubButton
│   │
│   └── /settings                 SettingsPage
│         ├── ApiKeyForm (masked)
│         ├── ModelPicker
│         └── WebhookInfo
│
├── Layout
│   ├── TopNav
│   ├── SideNav
│   └── Toaster
│
└── Providers
    ├── QueryClientProvider (TanStack Query)
    ├── ThemeProvider
    └── ApiClientProvider (axios + interceptors)
```

Shared primitives: `Button`, `Badge`, `Card`, `Dialog`, `Drawer`, `Skeleton`, `EmptyState`, `ErrorBoundary`, `CodeBlock` (Shiki highlighter).

State:
- Server state: TanStack Query (caching, polling for review status every 2s until terminal).
- Client state: Zustand for UI-only (open dialogs, filters).

---

## 8. Implementation Order (Phases & Dependencies)

Each phase ends with: passing tests, lint clean, README section updated, one-command `docker compose up` still works.

### Phase 1 — Scaffold & Infra (no AI yet)
**Depends on:** nothing.
Deliverables:
- npm workspaces monorepo, `.env.example`, `.gitignore`, `docker-compose.yml` (redis, backend, frontend).
- Express server with `/api/health`, error middleware, pino logger, CORS, helmet, rate-limit.
- Vite React app with Tailwind, routes stubbed, TanStack Query wired, axios client.
- Jest + supertest (backend); Vitest + RTL (frontend).
- GitHub Actions: lint + test on push.
- README quickstart.

Exit criteria: `docker compose up` → frontend at :5173, backend at :3001, `GET /api/health` 200, CI green.

### Phase 2 — GitHub Integration
**Depends on:** Phase 1.
Deliverables:
- `GitHubService` wrapping Octokit: list repos, get PR, get diff, get file content, post review comments.
- Endpoints: `POST /api/repos`, `GET /api/repos`, `GET /api/repos/:id/pulls`, `GET .../pulls/:num`, `GET .../pulls/:num/diff`.
- Redis caching (§4) for PR meta, diffs, file content. Cache-miss metrics.
- Local persistence: SQLite via `better-sqlite3` (or lowdb for v1) for repos + reviews.
- Frontend: RepoManagerPage (add repo, list), PullListPage, PullDetailPage with DiffViewer (read-only).
- Tests: unit (services, with nock-mocked GitHub API), integration (supertest), RTL component tests for DiffViewer.

Exit criteria: add public repo → see its PRs → open PR → diff renders.

### Phase 3 — RAG Engine
**Depends on:** Phase 2.
Deliverables:
- `EmbedService`: batched embeddings with Redis cache.
- `VectorStoreService`: Pinecone client, upsert/query/deleteNamespace, mocked in tests.
- `RagService`: chunking (tree-sitter JS/TS/Python + line fallback), retrieval with MMR.
- `ReviewService`: per-file prompt build, LLM call, JSON parse + ajv validate, retry-on-malformed, per-PR aggregation.
- BullMQ queues: `indexQueue`, `reviewQueue`. Workers in same process (dev) or separate (prod).
- Endpoints: `POST /api/repos/:id/index`, `GET /api/repos/:id/index/status`, `POST /api/reviews`, `GET /api/reviews/:id`.
- Prompt-cache: `acr:llm:resp:*`.
- KB seed script: fetch a curated OWASP Top 10 + best-practice doc set, embed, upsert to `kb:best-practices`.
- Tests: golden-file tests for prompt assembly, snapshot tests for chunker, contract tests for output schema using recorded fixtures.

Exit criteria: index small repo (< 200 files) in under 60s. Review a 5-file PR end-to-end with real OpenAI + Pinecone keys in ≤ 15s.

### Phase 4 — Frontend Review UX
**Depends on:** Phase 3.
Deliverables:
- ReviewPanel with RunReview button, polling via TanStack Query.
- CommentCard with severity coloring, citations popover, inline-on-diff placement.
- DashboardPage stats cards fed by `/api/reviews` aggregations + `/api/health/deep`.
- Settings page with model picker + webhook URL display.
- Empty states, skeletons, error boundaries.
- RTL tests for ReviewPanel lifecycle (queued → running → completed).

Exit criteria: demo flow works without touching terminal.

### Phase 5 — Webhooks & Auto-Review
**Depends on:** Phase 4.
Deliverables:
- `POST /api/webhooks/github` with HMAC-SHA256 verify (`X-Hub-Signature-256`), idempotency via `X-GitHub-Delivery`.
- GitHub App registration docs in README (or PAT + webhook secret for single-repo dev).
- On `pull_request.opened|synchronize|reopened` → enqueue review → post comments via `POST /api/reviews/:id/post-to-github`.
- Smee.io / cloudflared instructions for local webhook tunneling.
- Tests: signature verification (valid, invalid, replay), event-type routing.

Exit criteria: push to a PR → comments appear on the PR within ~15s with no manual click.

### Phase 6 — Testing, CI/CD, Polish
**Depends on:** Phase 5.
Deliverables:
- Coverage ≥ 80% on backend services, ≥ 70% on frontend.
- E2E test with Playwright: scripted demo flow against mocked OpenAI + Pinecone.
- GitHub Actions: matrix (node 20/22), cache npm, run lint + unit + integration + e2e, build docker images, push to GHCR on tag.
- Dockerfiles multi-stage, non-root user, healthchecks.
- `docker compose up --profile prod` for prod-like run.
- README: architecture diagram, demo GIF, benchmark table, cost breakdown, "How it works" section (great for interviews), roadmap.
- LICENSE (MIT), CONTRIBUTING, SECURITY.md (HMAC, secret handling).

Exit criteria: green CI, tagged v1.0.0, README interview-ready.

---

## 9. Risks & Mitigations

| Risk                                                  | Mitigation                                                               |
|-------------------------------------------------------|--------------------------------------------------------------------------|
| OpenAI cost blow-up                                   | Prompt + embedding + retrieval caches; `gpt-4o-mini` default; per-IP cap |
| Pinecone free-tier index limits                       | Single serverless index, namespaces per repo; TTL-cleanup on repo delete |
| LLM JSON malformed                                    | ajv validate → one repair retry → fail loud with diagnostic              |
| GitHub rate limits (5000/h PAT)                       | Redis cache + ETag revalidation + exponential backoff                    |
| Webhook replay / spoofing                             | HMAC verify + idempotency key on `X-GitHub-Delivery`                     |
| Large PRs blow context window                         | Per-file reviews + aggregation pass; cap files at 25, diff at 4k tokens  |
| Secrets leakage                                       | `.env` gitignored, `dotenv-safe`, redact in logs, CI secret scan         |
| Tree-sitter WASM binary size in container             | Lazy-load per language; multi-stage Dockerfile                           |

---

## 10. Open Questions (need your call before Phase 1)

1. **Persistence**: SQLite (`better-sqlite3`) or lowdb JSON file? SQLite is more "real" for interview optics; lowdb is simpler. Lean SQLite.
2. **Auth**: truly single-user demo (no login), or a toy JWT for resume talking points?
3. **GitHub App vs PAT**: App is more impressive + supports webhook secrets per install, PAT is faster to demo. Lean App, with PAT fallback documented.
4. **LLM provider lock-in**: OpenAI only, or abstract behind an interface to also support Anthropic/Claude? Abstraction adds ~1 day but reads well in reviews.
5. **E2E**: Playwright now (Phase 6) or defer to v1.1? Defer if time-boxed.

Reply with answers + `approved` to start Phase 1.
