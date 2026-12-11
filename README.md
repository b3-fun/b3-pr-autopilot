# PR Autopilot

**Managed coding harness PR reviewer and patch proposer on B3IQ.** Runs headless `opencode`, `codex`, `pi`, or `claude-code` agents via B3IQ `/v1/agents` with built-in B3IQ MCP tools, inspects live GitHub pull requests, streams turn tool calls & diffs over SSE, publishes shareable terminal replays, and supports GitHub HMAC webhooks.

<p>
<a href="https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-pr-autopilot">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/deploy-on-b3iq-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/deploy-on-b3iq-light.svg">
    <img alt="Deploy on B3IQ" src="./assets/deploy-on-b3iq-dark.svg" height="38">
  </picture>
</a>
&nbsp;
<a href="https://pr-autopilot.b3iq.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/try-live-demo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/try-live-demo-light.svg">
    <img alt="Try Live Demo" src="./assets/try-live-demo-dark.svg" height="38">
  </picture>
</a>
</p>

> **Try it live:** [pr-autopilot.b3iq.app](https://pr-autopilot.b3iq.app) · **Browse all templates:** [b3iq.org/platform/templates](https://b3iq.org/platform/templates)

<br/>

![PR Autopilot live on B3IQ](./assets/preview.png)

### Live Walkthrough (Captured with B3IQ Render)

![PR Autopilot animated demo on pr-autopilot.b3iq.app](./assets/demo.gif)

---

### Architecture

![PR Autopilot B3IQ Architecture](./assets/architecture.svg)

| B3IQ Primitive | Role in PR Autopilot | Keys Needed |
| :--- | :--- | :--- |
| **Managed Coding Harnesses** | Provisions & runs `opencode` / `codex` / `pi` / `claude-code` instances via `/v1/agents` | None (`opencode`/`codex` on `b3os/default`) |
| **Platform Inference** | `b3os/default` powers harness code reasoning and structured review verdicts | None |
| **Browsers (`vision`)** | Reads public GitHub PR diffs, files, and CI logs with zero GitHub token | None |
| **Replay + SQLite Volume** | Shareable harness turn links + `1 GiB` `/data` SQLite review & webhook history | None |

---

## B3IQ vs. DIY Stack

![B3IQ vs. DIY Stack — PR Autopilot](./assets/stack-comparison.svg)

| Stack | Vendors | External Keys | Solo (100/mo) | Team (1,000/mo · 4 devs) | Scale (10,000/mo · 5 devs) |
| :--- | :---: | :---: | ---: | ---: | ---: |
| **B3IQ Platform** (`512 MiB` service · `b3iq.yaml`) | **1** | **0** | `$6.04` | **`$10.34`** | **`$53.31`** |
| **Vercel** + Turso + Browserless + OpenRouter | 4 | 3 | `$0.24` | `$136.45` | `$178.50` |
| **Railway** + E2B + Browserless + OpenRouter | 4 | 3 | `$5.25` | `$198.00` | `$225.05` |

<sub>Right-sized 512 MiB B3IQ service; Qwen 3.5 9B FP8 token parity across stacks; Dec 2026 list prices. Solo reflects hobby free tiers. Full methodology, raw latency JSON, and reproducible harnesses in [b3-fun/b3-platform-benchmarks](https://github.com/b3-fun/b3-platform-benchmarks).</sub>

---

### Quickstart

```bash
# Deploy directly from GitHub on B3IQ (zero secrets required)
npx b3iq deploy https://github.com/b3-fun/b3-pr-autopilot

# Or run locally with tests
npm install && npm test
DEMO_MODE=1 npm start   # http://localhost:8000
```

<details>
<summary><strong>API, Harnesses & Evals</strong></summary>

- **Harnesses:** `opencode` (default, zero-key), `codex`, `pi`, `claude-code` — configured via `/v1/agents` with built-in `b3os` MCP toolsets.
- **Endpoints:** `GET /healthz`, `GET /api/harnesses`, `POST /api/reviews`, `GET /api/reviews/:id/stream` (SSE), `POST /api/webhooks/github`, `POST /api/eval`.
- **CI Evals:** `b3iq.yaml` runs `evals/cases.jsonl` verifying PR review structure and severity tagging.

</details>

Apache-2.0 · Built with [B3IQ](https://b3iq.org)
