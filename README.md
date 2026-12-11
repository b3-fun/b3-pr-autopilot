# b3-pr-autopilot

[![Deploy on B3IQ](https://b3iq.org/button.svg)](https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-pr-autopilot)

Autonomous GitHub pull request reviewer and patch proposer running on [B3IQ Managed Harnesses](https://docs.b3iq.org/platform/harnesses) (`/v1/agents`).

Give it a GitHub PR URL or connect a GitHub webhook. PR Autopilot fetches the PR diff, ensures a coding harness agent (`opencode`, `codex`, `pi`, or `claude-code`) exists, and runs the turn inside a persistent per-repository Firecracker microVM. Live `harness.*` tool and model events stream straight to the web console, structured findings render beside a copyable unified patch diff, and finished turns publish as shareable B3IQ Turn Replay URLs (`POST /v1/agents/sessions/{id}/replays`).

Public pull requests run out of the box on B3IQ's built-in `node` model (`b3iq/default`) with zero external API keys.

## Deploy on B3IQ

Click the button above or run one command:

```bash
npx b3iq deploy https://github.com/b3-fun/b3-pr-autopilot
```

B3IQ reads `b3iq.yaml`, installs the five npm dependencies inside a build sandbox, mounts the `reviews` volume at `/data`, binds port `8000` to a public URL, and grants the service its own in-sandbox credentials at `http://127.0.0.1:7700`.

You can also deploy the standalone reviewer harness definition directly with the B3IQ CLI:

```bash
b3iq harness deploy -f harness/pr-reviewer.json
```

If you skip that command, PR Autopilot provisions `pr-autopilot-reviewer` automatically on the first review or when you click **Provision Harness** in the UI.

## What runs on B3IQ with zero external keys

| Component | B3IQ Primitive | Credentials Needed |
| --- | --- | --- |
| Web console and webhook server | Service in `b3iq.yaml` (`node src/server.ts`, Node 24) | None (in-sandbox grant at `http://127.0.0.1:7700`) |
| Coding agent microVMs | Managed Harnesses (`POST /v1/agents`, 1 VM per repo key) | None (`agents:read`, `agents:write`, `agents:run` grant) |
| Default code review model | Built-in `node` profile (`b3iq/default`) | None (`model/b3iq/default` in `uses`) |
| Turn trace and shareable replay | `GET /v1/agents/sessions/{id}/trace` and `POST .../replays` | None |
| Review history and patch archive | Mounted ext4 Volume (`/data/pr-autopilot.db`, SQLite WAL) | None |
| Automated review quality evals | `evals/` suite (`review-quality` via `POST /api/eval`) | None |

Optional credentials when you want them:

- `GITHUB_TOKEN`: read private repositories and raise the GitHub API limit from 60 to 5,000 requests/hour.
- `GITHUB_WEBHOOK_SECRET`: enforce `X-Hub-Signature-256` verification on `POST /api/webhooks/github`.
- `B3IQ_PROVIDER_CONNECTION` + `B3IQ_PROVIDER_NAME` + `B3IQ_PROVIDER_MODEL`: route harnesses to a frontier model using a B3IQ Vault connection (OpenRouter, Anthropic, or OpenAI).

## How a review executes

1. **Fetch PR context**: Parses `https://github.com/<owner>/<repo>/pull/<number>`, reads PR metadata, changed files, and the unified diff from GitHub (capped at 140 KB).
2. **Ensure harness agent**: Checks `GET /v1/agents/pr-autopilot-reviewer` (or `pr-autopilot-reviewer-<kind>` for non-default harnesses). Creates or updates it with `permissions: "auto"`, `mode: "api"`, narrowed `mcp.b3iq.toolsets: ["vision", "infer"]`, and an egress allowlist covering GitHub and package registries.
3. **Stream the turn**: Sends `POST /v1/agents/{agent}/instances/{owner-repo}/messages` with `Accept: text/event-stream`. Untrusted PR metadata and diffs travel in the quoted `context` array (`<b3os-context>`), separated from review instructions in `text`.
4. **Record and parse**: Persists every `harness.tool.requested`, `harness.tool.completed`, `harness.model.completed`, `harness.message`, and `harness.turn.completed` event in SQLite while pushing live SSE frames to connected browsers. Extracts severity-sorted findings (`critical`, `warning`, `nit`), unified patch diffs, and the turn trace waterfall.
5. **Publish replay**: On click (or `POST /api/reviews/{id}/replay`), calls `POST /v1/agents/sessions/{session_id}/replays` and saves the `usercontent.b3iq.app` URL and embed snippet.

## Local development

Requires Node 24 or newer (uses native TypeScript type stripping and built-in `node:sqlite`).

```bash
npm install
cp .env.example .env
```

Run against B3IQ Cloud locally:

```bash
B3IQ_API_URL=https://api.b3iq.org B3IQ_API_KEY=b3iq_key_... npm run dev
```

Preview the UI offline without a B3IQ key (explicit demo simulation mode):

```bash
npm run demo
```

Open `http://127.0.0.1:8000`.

Run typechecks and the integration test suite (backed by local mock B3IQ and GitHub HTTP servers):

```bash
npm run typecheck
npm test
```

## GitHub webhook setup

Point a repository or organization webhook at:

```text
https://<your-app>.b3iq.app/api/webhooks/github
```

- Content type: `application/json`
- Secret: match `GITHUB_WEBHOOK_SECRET`
- Events: **Pull requests** (`opened`, `synchronize`, `reopened`, and `ready_for_review` trigger a review; draft PRs and `ping` payloads are acknowledged and skipped)

Signature verification uses `crypto.timingSafeEqual` over the `X-Hub-Signature-256` HMAC-SHA256 digest.

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/healthz` | Service readiness, SQLite ping, and runtime mode |
| `GET` | `/api/harnesses` | Available harness kinds (`/v1/agents/harnesses`) merged with provisioned agents |
| `POST` | `/api/harnesses/ensure` | Create or update `pr-autopilot-reviewer` via `/v1/agents` |
| `POST` | `/api/reviews` | Start a PR review (`{ pr_url, harness_kind, mode, focus }`) |
| `GET` | `/api/reviews` | List persisted reviews (`?limit=50&repo=owner/repo`) |
| `GET` | `/api/reviews/:id` | Fetch a review with events, findings, patch diff, trace, and replay link |
| `GET` | `/api/reviews/:id/stream` | SSE stream of live `harness.*` events and terminal `review.completed` / `review.failed` |
| `POST` | `/api/reviews/:id/replay` | Publish a shareable B3IQ Turn Replay URL for the review's session |
| `GET` | `/api/reviews/:id/export.md` | Download the review findings and unified patch as Markdown |
| `DELETE` | `/api/reviews/:id` | Remove a review and its event log from SQLite |
| `POST` | `/api/webhooks/github` | Verified GitHub `pull_request` webhook receiver |
| `POST` | `/api/eval` | Diff evaluation endpoint wired into `b3iq.yaml`'s `review-quality` eval suite |

## Repository layout

```text
b3iq.yaml                 v1 B3IQ deploy manifest (service, volume, grant, evals)
harness/pr-reviewer.json  Standalone B3IQ Managed Harness definition (opencode + node model)
evals/cases.jsonl         Pull request diff benchmark cases
evals/rubric.md           Judge rubric for the review-quality eval suite
src/server.ts             HTTP server entrypoint with SIGTERM graceful drain
src/app.ts                Hono routes, SSE streaming, and no-cache static assets
src/orchestrator.ts       GitHub -> Harness -> Trace -> Replay execution pipeline
src/b3iq.ts               B3IQ /v1/agents and /v1/infer HTTP + SSE client
src/github.ts             PR URL parser, diff fetcher, and HMAC-SHA256 webhook verifier
src/db.ts                 SQLite WAL persistence using Node 24 built-in node:sqlite
src/parser.ts             Structured findings parser and Markdown exporter
public/                   Zero-CDN dark/light web console using relative asset URLs
test/server.test.ts       Unit and HTTP integration tests against mock B3IQ + GitHub servers
```

## License

Apache-2.0. See [LICENSE](./LICENSE).
