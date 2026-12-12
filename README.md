<p align="center">
  <img src="./assets/hero-banner.png" alt="PR Autopilot on B3IQ" width="880" />
</p>

<p align="center">
  <a href="https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-pr-autopilot">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/deploy-on-b3iq-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/deploy-on-b3iq-light.svg">
      <img alt="Deploy on B3IQ" src="./assets/deploy-on-b3iq-dark.svg" height="38">
    </picture>
  </a>&nbsp;&nbsp;
  <a href="https://pr-autopilot.b3iq.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/try-live-demo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/try-live-demo-light.svg">
      <img alt="Try Live Demo" src="./assets/try-live-demo-dark.svg" height="38">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://pr-autopilot.b3iq.app"><b>Live App</b></a> &middot;
  <a href="#live-walkthrough">Demo</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#b3iq-vs-diy-stack">B3IQ vs. DIY</a> &middot;
  <a href="#quickstart">Quickstart</a> &middot;
  <a href="https://b3iq.org/platform/templates">All Templates</a>
</p>

Runs headless `opencode`, `codex`, `pi`, or `claude-code` coding agents via B3IQ `/v1/agents` to review live GitHub pull requests and propose patches. Streams tool calls and diffs over SSE, saves shareable turn replays, and handles signed GitHub webhooks.

<p align="center">
  <img src="./assets/preview.png" alt="PR Autopilot live on B3IQ" width="880" />
</p>

## Live Walkthrough

<p align="center">
  <img src="./assets/demo.gif" alt="PR Autopilot animated walkthrough on pr-autopilot.b3iq.app" width="880" />
</p>

<p align="center"><em>Reviewing a live GitHub pull request with a managed coding harness on pr-autopilot.b3iq.app.</em></p>

## Architecture

<p align="center">
  <img src="./assets/architecture.png" alt="PR Autopilot B3IQ architecture" width="880" />
</p>

<p align="center"><em>Managed coding harnesses, zero-token PR browsing, co-located inference, and SQLite replay history in one b3iq.yaml.</em></p>

## B3IQ vs. DIY Stack

<p align="center">
  <img src="./assets/stack-comparison.png" alt="B3IQ vs. DIY Stack — PR Autopilot" width="880" />
</p>

<p align="center"><em>Right-sized 512 MiB B3IQ service with Qwen 3.5 9B FP8 token parity (Dec 2026 list prices; solo hobby free tiers differ). Methodology and raw JSON in <a href="https://github.com/b3-fun/b3-platform-benchmarks">b3-fun/b3-platform-benchmarks</a>.</em></p>

<details>
<summary><strong>View full 3-tier cost breakdown (Solo / Team / Scale)</strong></summary>

<br/>

| Stack | Vendors | External Keys | Solo (100/mo) | Team (1,000/mo · 4 devs) | Scale (10,000/mo · 5 devs) |
| :--- | :---: | :---: | ---: | ---: | ---: |
| **B3IQ Platform** (`512 MiB` · `b3iq.yaml`) | **1** | **0** | `$6.04` | **`$10.34`** | `$53.31` |
| **Vercel + Turso + Browserless + OpenRouter** | 4 | 3 | `$0.24` | `$136.45` | `$178.50` |
| **Railway + E2B + Browserless + OpenRouter** | 4 | 3 | `$5.25` | `$198.00` | `$225.05` |

</details>

## Quickstart

```bash
# Deploy directly from GitHub on B3IQ (zero secrets required)
npx b3iq deploy https://github.com/b3-fun/b3-pr-autopilot

# Local tests & offline demo
npm install && npm test
DEMO_MODE=1 npm start   # http://localhost:8000
```

<details>
<summary><strong>Harnesses, webhooks, API & CI evals</strong></summary>

<br/>

- **Harnesses:** `opencode` (default, zero-key), `codex`, `pi`, and `claude-code` provisioned via `/v1/agents` with built-in B3IQ MCP tools.
- **Endpoints:** `GET /healthz`, `GET /api/harnesses`, `POST /api/reviews`, `GET /api/reviews/:id/stream` (SSE), `POST /api/webhooks/github`, `POST /api/eval`.
- **Storage:** `1 GiB` `/data` SQLite archive for review verdicts, webhook deliveries, and shareable replay links.
- **CI evals:** `b3iq.yaml` runs `evals/cases.jsonl` verifying structured PR review output and severity tags.

</details>

---

Apache-2.0 · Built on [B3IQ](https://b3iq.org) · [Browse all templates](https://b3iq.org/platform/templates)
