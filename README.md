# PR Autopilot

**Autonomous GitHub PR reviewer and patch proposer powered by B3IQ Managed Harnesses (`/v1/agents`) — zero external API keys.**

Paste any public GitHub PR URL or connect a GitHub webhook. PR Autopilot provisions a coding harness (`opencode`, `codex`, `pi`, or `claude-code`), runs the review inside a persistent per-repository Firecracker microVM, streams live `harness.*` tool and model events, extracts Critical/Warning/Nit findings plus a unified diff patch, and publishes a shareable Turn Replay URL.

<a href="https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-pr-autopilot">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/deploy-on-b3iq-light.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/deploy-on-b3iq-dark.svg">
    <img alt="Deploy on B3IQ" src="./assets/deploy-on-b3iq-dark.svg" height="36">
  </picture>
</a>

---

### Architecture

![PR Autopilot B3IQ Architecture](./assets/architecture.svg)

| B3IQ Primitive | Role in PR Autopilot | Keys Needed |
| :--- | :--- | :--- |
| **Managed Harnesses** | `POST /v1/agents` runs unmodified `opencode`, `codex`, `pi`, or `claude-code` in a warm Firecracker VM per repo | None (`opencode`/`codex`/`claude-code`) |
| **Built-in Node Model** | `b3os/default` powers keyless code review &amp; patch synthesis with `mcp.b3os: [vision, infer]` | None |
| **Per-Repo Sleep/Wake** | `POST /v1/agents/{agent}/instances/{owner-repo}/messages` streams live `harness.*` events and sleeps between PRs | None |
| **Trace &amp; Turn Replay** | `GET /v1/agents/sessions/{id}/trace` + `POST .../replays` publishes shareable `usercontent.b3iq.app` links | None |
| **Persistent Volume** | `1 GiB` SQLite WAL volume at `/data/pr-autopilot.db` stores review history, findings, patches, and replays | None |

---

### Quickstart

```bash
# Deploy directly from GitHub on B3IQ (zero secrets required for public PRs)
npx b3iq deploy https://github.com/b3-fun/b3-pr-autopilot

# Run tests & typecheck locally
npm install && npm test && npx tsc --noEmit

# Local UI preview
DEMO_MODE=1 npm start   # http://localhost:8000
```

<details>
<summary><strong>API, GitHub Webhooks &amp; Evals</strong></summary>

- **GitHub Webhook:** Point repository `pull_request` webhooks at `POST ./api/webhooks/github` (optional HMAC-SHA256 verification via `GITHUB_WEBHOOK_SECRET`, optional private repo access via `GITHUB_TOKEN`, optional BYO model provider via `B3IQ_PROVIDER_CONNECTION`).
- **Endpoints:** `GET /healthz`, `GET /api/harnesses`, `POST /api/harnesses/ensure`, `POST /api/reviews`, `GET /api/reviews/:id/stream` (SSE), `POST /api/reviews/:id/replay`, `GET /api/reviews/:id/export.md`, `POST /api/eval`.
- **Evals:** `b3iq.yaml` wires `evals/cases.jsonl` and `evals/rubric.md` to `POST /api/eval` (`review-quality`).

</details>

Apache-2.0 · Built with [B3IQ](https://b3iq.org)
