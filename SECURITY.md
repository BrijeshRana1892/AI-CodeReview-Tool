# Security

Report vulnerabilities through GitHub's private vulnerability reporting on this repository, not in a public issue.

## Deployment model

This is a single-user tool with **no authentication**. Anyone who can reach the API can start reviews, which cost money, and post to GitHub with your token. The compose files bind to 127.0.0.1. If you expose the app, put an authenticating proxy in front of everything except `/api/webhooks/github`.

When you use a tunnel for webhooks, forward only that path if the tunnel supports it. Otherwise the whole API becomes public while the tunnel is open.

## Controls

- **Webhooks:** HMAC-SHA256 over the raw body, compared in constant time. Without `GITHUB_WEBHOOK_SECRET` the endpoint returns 503. Delivery ids and commit SHAs prevent replays from starting a second review.
- **Cross-site requests:** state-changing requests from an origin outside `CORS_ORIGIN` are rejected.
- **Secrets:** read from the environment only. The API reports whether a key is set, never its value. Logs redact authorization and signature headers.
- **Prompt injection:** pull request content is untrusted. The model has no tools, its output must match a JSON schema, citations are checked against the material it was shown, and @mentions are defused before posting. A crafted pull request can still influence what a review says, so do not use reviews as a merge gate.
- **Data sharing:** diffs, surrounding code and indexed files are sent to OpenAI, and to Pinecone when configured. Do not track repositories whose code may not leave your environment.

## GitHub token

Use a fine-grained token limited to the repositories you review, with Contents (read) and Pull requests (read and write).
