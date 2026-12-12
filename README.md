# PR Autopilot

**Why did the catalog skip an item?** Choose **Watch a sample review** to see how a coding agent spots an off-by-one error. Inspect the command, jump to the line and compare the proposed fix. The sample uses simulated events and timings.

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
  <img src="./assets/preview.png" alt="PR Autopilot showing a simulated OpenCode tool call and the pagination finding" width="1040" />
</p>

## Review a change

1. Enter a **public GitHub PR** and choose a coding agent. **Review** returns findings. **Fix** also asks for a patch. Select **Run** to start.
2. Select a step to see its recorded input and output. **Replay steps** plays the saved highlights locally. **Show trace** opens the event list and any available spans. Publishing a shareable replay is a separate action under **Export**.
3. Select a finding to highlight the matching line in the saved diff. **Download diff** saves the input, while **Inspect patch** shows the proposed change. Check the patch against the PR head and run the tests yourself. Commands listed in the report are model claims.

**Paste diff** sends the pasted change to direct inference in live mode. It skips saved history and replay. Remove secrets first and export JSON before leaving the page.

## Run locally

From the repository root with Node.js 24 or newer, run

```bash
npm ci
npm test
npm run typecheck
HOST=127.0.0.1 DATA_DIR=./data/demo npm run demo
```

Open [localhost:8000](http://127.0.0.1:8000). Demo mode uses the sample PR. Pasted diffs get an input preview without model findings.

## Run live

Deploy [b3iq.yaml](./b3iq.yaml) with access to B3IQ inference and agent read, write and run permissions. Running a public PR review can provision or update the selected managed agent. The service requests only `infer:run` for the reviewer. Reviewer names, provider connections and models are configured by the deployer. The app leaves agents owned by other applications alone. If managed harnesses are disabled, the review can fall back to direct inference. The console labels that path. Live activity consumes credits.

- **Agent** — `DEFAULT_HARNESS` accepts `opencode`, `codex`, `pi` or `claude-code`. Availability depends on the deployment. `DEFAULT_MODEL` defaults to `b3os/default`.
- **History** — The server keeps reviews, source snapshots and traces in SQLite on `/data`. A 30-day HttpOnly cookie scopes access to this browser. Losing the cookie removes access but leaves records on disk. Rows created before browser scoping remain hidden.
- **GitHub** — `GITHUB_TOKEN` is optional for public PRs. Set `GITHUB_WEBHOOK_SECRET` to enable signed deliveries to `POST /api/webhooks/github`. The default service port is public. Restrict access before exposing paid actions.

For a local live run, unset `DEMO_MODE`, configure `B3IQ_API_URL` and supply `B3IQ_API_KEY` as a secret if your gateway requires it. Use `HOST=127.0.0.1 DATA_DIR=./data/live npm start` to keep live history separate.

## Verify the input

Compare `shasum -a 256 input-*.diff` with **SHA-256**. The digest covers the exact saved input, capped at 140,000 bytes. Check omitted changes separately when the app flags a partial diff. GitHub may also omit binary or oversized files. A highlighted row indicates a unique path and line match within a hunk. Ambiguous and deleted lines remain unlinked.

API clients can start a sample with `POST /api/reviews` and `{"sample":true}`. Keep the returned cookie for `GET /api/reviews/:id` and `GET /api/reviews/:id/stream`. Use `POST /api/review-diff` for a transient pasted change.

---

[Apache 2.0](./LICENSE) · [B3IQ](https://b3iq.org) · [Browse templates](https://b3iq.org/platform/templates)
