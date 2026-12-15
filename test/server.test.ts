import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.ts";
import { B3IQClient, B3IQError } from "../src/b3iq.ts";
import { loadConfig } from "../src/config.ts";
import { ReviewStore } from "../src/db.ts";
import { captureInput, groundReview, linkFindings } from "../src/evidence.ts";
import { parsePrUrl, verifyGitHubSignature, extractWebhookPr } from "../src/github.ts";
import { ReviewOrchestrator } from "../src/orchestrator.ts";
import { extractTrailingJsonObject, formatReviewMarkdown, parseReviewOutput } from "../src/parser.ts";
import type { ReviewRecord } from "../src/types.ts";
import type { ClientOptions } from "@b3iq/sdk";

interface MockServerHandle {
  url: string;
  close: () => Promise<void>;
}

function listenServer(server: http.Server): Promise<MockServerHandle> {
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Unexpected server address"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

/** SDK options that send every call to a mock node and read no key from this machine. */
function mockNode(url: string, options: ClientOptions = {}): ClientOptions {
  return { nodeUrl: url, apiKey: null, ...options };
}

/** Answers with an RFC 9457 problem, the error body of the B3IQ API. */
function sendProblem(
  res: http.ServerResponse,
  status: number,
  code: string,
  detail: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, { "Content-Type": "application/problem+json", ...headers });
  res.end(
    JSON.stringify({ type: `https://docs.b3iq.org/errors#${code}`, title: code, status, code, detail, ...extra }),
  );
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

describe("PR Autopilot unit helpers", () => {
  it("keeps an exact UTF-8 prefix and never approves a partial diff", () => {
    const raw = "+café\r\n+" + "😃".repeat(40_000);
    const input = captureInput(raw, "github");
    assert.equal(input.diff, "+café\r\n");
    assert.equal(input.total_bytes, Buffer.byteLength(raw));
    assert.equal(input.bytes, Buffer.byteLength(input.diff));
    assert.equal(input.sha256, createHash("sha256").update(input.diff).digest("hex"));
    assert.equal(input.truncated, true);
    assert.equal(captureInput("+😃😃", "patch", 7).diff, "+😃");
    const result = groundReview(input, { verdict: "approve", summary: "", findings: [], tests_run: [], patch_diff: input.diff });
    assert.equal(result.verdict, "comment");
    assert.equal(result.patch_diff, "");
  });

  it("exposes only meaningful Fix patches, even when the model echoes a reformatted input", () => {
    const heading = "--- a/cart.ts\n+++ b/cart.ts\n@@ -3 +3 @@";
    const input = captureInput("diff --git a/cart.ts b/cart.ts\nindex a12..b34 100644\n" +
      heading + "\n-  return price;\n+  return price + tax;\n", "github");
    const parse = (patch: string) => parseReviewOutput(JSON.stringify({ verdict: "approve", findings: [], patch }));
    const fix = heading + "\n-  return price + tax;\n+  return price + (tax ?? 0);";
    assert.equal(groundReview(input, parse(fix), "review").patch_diff, "");
    assert.equal(groundReview(input, parse(input.diff), "review").patch_diff, "");
    assert.equal(groundReview(input, parse(fix), "fix").patch_diff, fix);
    for (const invalid of [
      input.diff,
      "```diff\n" + heading.replace("-3 +3", "-4 +4") + "\r\n-return price;\r\n+return price+tax;\r\n```",
      heading + "\n+return price + tax;",
      heading + "\n-  return value;\n+return   value;  ",
      heading + "\n unchanged context",
      "--- a/cart.ts\n+++ b/cart.ts\n+missing hunk",
      "No patch needed.",
    ]) {
      assert.equal(groundReview(input, parse(invalid), "fix").patch_diff, "", invalid);
    }
  });

  it("matches only unique new-side hunk rows with a real path and a positive integer line", () => {
    const raw = "--- a/old.ts\n+++ b/new.ts\n@@ -9,2 +9,2 @@\n-old\n+fresh\n other\n@@ -41 +41 @@\n-red\n+blue\n";
    const finding = { file: "./new.ts", line: 41, title: "Check this", severity: "nit" as const, explanation: "", suggestion: "" };
    const mapped = linkFindings(captureInput(raw, "paste"), [
      finding, { ...finding, line: 9 }, { ...finding, file: "old.ts" }, { ...finding, line: 40 },
    ]);
    assert.deepEqual(mapped.map(f => f.input_row), [9, 5, null, null]);
    assert.equal(linkFindings(captureInput(raw + raw, "patch"), [finding])[0].input_row, null);
    const out = parseReviewOutput(JSON.stringify({ findings: [{ ...finding, line: -1, input_row: 5 }] }));
    assert.equal(out.findings[0].line, null);
    assert.equal(out.findings[0].input_row, undefined);
  });

  it("parses valid GitHub PR URLs and rejects invalid ones", () => {
    const parsed = parsePrUrl("https://github.com/b3-fun/b3-pr-autopilot/pull/42/files");
    assert.equal(parsed.owner, "b3-fun");
    assert.equal(parsed.repo, "b3-pr-autopilot");
    assert.equal(parsed.number, 42);
    assert.equal(parsed.slug, "b3-fun/b3-pr-autopilot");
    assert.equal(parsed.instance_key, "b3-fun-b3-pr-autopilot");
    assert.equal(parsed.canonical_url, "https://github.com/b3-fun/b3-pr-autopilot/pull/42");

    assert.throws(() => parsePrUrl("https://gitlab.com/a/b/merge_requests/1"));
    assert.throws(() => parsePrUrl("not-a-url"));
  });

  it("verifies GitHub HMAC-SHA256 webhook signatures in constant time", () => {
    const secret = "whsec_test_secret_12345";
    const body = JSON.stringify({ action: "opened" });
    const sig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
    assert.equal(verifyGitHubSignature(body, sig, secret), true);
    assert.equal(verifyGitHubSignature(body, "sha256=" + "0".repeat(64), secret), false);
    assert.equal(verifyGitHubSignature(body, "sha256=short", secret), false);
    assert.equal(verifyGitHubSignature(body, undefined, secret), false);
  });

  it("extracts structured findings and unified patch from fenced JSON output", () => {
    const raw = [
      "I checked the PR diff and ran tests.",
      "```json",
      JSON.stringify({
        verdict: "request_changes",
        summary: "Found SQL injection in user lookup.",
        findings: [
          {
            severity: "warning",
            title: "Missing input length check",
            file: "src/users.ts",
            line: 8,
            explanation: "Long queries can spike CPU.",
            suggestion: "Cap query length at 128 chars.",
          },
          {
            severity: "critical",
            title: "SQL injection in LIKE clause",
            file: "src/users.ts",
            line: 13,
            explanation: "User query is concatenated into SQL.",
            suggestion: "Bind a prepared parameter.",
          },
        ],
        patch: "diff --git a/src/users.ts b/src/users.ts\n--- a/src/users.ts\n+++ b/src/users.ts\n@@ -12,2 +12,1 @@\n-bad\n+good",
        tests_run: ["npm test"],
      }),
      "```",
    ].join("\n");

    const parsed = parseReviewOutput(raw);
    assert.equal(parsed.verdict, "request_changes");
    assert.equal(parsed.findings.length, 2);
    assert.equal(parsed.findings[0].severity, "critical"); // sorted critical first
    assert.equal(parsed.findings[1].severity, "warning");
    assert.match(parsed.patch_diff, /^diff --git a\/src\/users\.ts/);
    assert.deepEqual(parsed.tests_run, ["npm test"]);
  });

  it("extracts trailing JSON containing escaped quotes and braces without corrupting scan", () => {
    const payload = {
      verdict: "request_changes",
      summary: 'Found unescaped quote in template "{foo}" and backslash \\"bar\\" handling.',
      findings: [
        {
          severity: "critical",
          title: 'Use "prepared" statements',
          file: "src/users.ts",
          line: 13,
          explanation: 'Code does `const s = "a { b } \\"c\\"";` which breaks parser.',
          suggestion: 'Replace with `stmt.run("safe")` and avoid trailing backslash \\',
        },
      ],
      patch: "",
      tests_run: [],
    };
    const raw = `Here is my review after checking {some prose braces}:\n${JSON.stringify(payload)}`;
    const extracted = extractTrailingJsonObject(raw);
    assert.equal(extracted, JSON.stringify(payload));

    const parsed = parseReviewOutput(raw);
    assert.equal(parsed.verdict, "request_changes");
    assert.equal(parsed.findings.length, 1);
    assert.equal(parsed.findings[0].title, 'Use "prepared" statements');
  });

  it("falls back to B3OS_API_KEY for the key sent to the API", async () => {
    const keys = { B3IQ_API_KEY: process.env.B3IQ_API_KEY, B3OS_API_KEY: process.env.B3OS_API_KEY };
    delete process.env.B3IQ_API_KEY;
    process.env.B3OS_API_KEY = "b3os_secret_key";
    const seen: Array<string | null> = [];
    try {
      const client = new B3IQClient({
        baseUrl: "https://api.b3iq.test",
        nodeUrl: null,
        socketPath: false,
        fetch: async (_url, init) => {
          seen.push(new Headers(init?.headers).get("authorization"));
          return Response.json({ object: "list", data: [] });
        },
      });
      assert.deepEqual(await client.listHarnessKinds(), []);
    } finally {
      for (const [name, value] of Object.entries(keys)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
    assert.deepEqual(seen, ["Bearer b3os_secret_key"]);
  });

  it("reaches B3IQ only through @b3iq/sdk", () => {
    const src = new URL("../src/", import.meta.url);
    for (const file of readdirSync(src)) {
      // github.ts calls the GitHub API, a third party, directly.
      if (file === "github.ts") continue;
      const code = readFileSync(new URL(file, src), "utf8");
      assert.doesNotMatch(code, /\/v1\/[a-z]/, `${file} names an API path: call it through @b3iq/sdk`);
      assert.doesNotMatch(code, /\bfetch\(/, `${file} calls fetch: call B3IQ through @b3iq/sdk`);
    }
  });
});

describe("PR Autopilot HTTP API & B3IQ Harness Integration", () => {
  let b3iqMock: MockServerHandle;
  let githubMock: MockServerHandle;
  let tempDir: string;
  let store: ReviewStore;
  let orchestrator: ReviewOrchestrator;
  let app: ReturnType<typeof createApp>;

  const webhookSecret = "whsec_autopilot_integration_test";
  const createdAgents = new Map<string, Record<string, unknown>>();
  const recordedRequests: Array<{ method: string; url: string; body?: unknown }> = [];

  const sampleHarnessJson = {
    verdict: "request_changes",
    summary: "Detected SQL injection in src/users.ts and missing constant-time comparison in src/webhook.ts.",
    findings: [
      {
        severity: "critical",
        title: "SQL injection in findUsers",
        file: "src/users.ts",
        line: 13,
        explanation: "Direct string interpolation into SQL query permits injection.",
        suggestion: "Use a parameterized statement with `?` placeholder.",
      },
      {
        severity: "warning",
        title: "Timing-unsafe signature check",
        file: "src/webhook.ts",
        line: 10,
        explanation: "String equality leaks digest prefix timing.",
        suggestion: "Use crypto.timingSafeEqual.",
      },
    ],
    patch: [
      "diff --git a/src/users.ts b/src/users.ts",
      "--- a/src/users.ts",
      "+++ b/src/users.ts",
      "@@ -12,2 +12,1 @@",
      "-  const sql = `SELECT id FROM users WHERE email LIKE '%${query}%'`;",
      "+  return db.prepare('SELECT id FROM users WHERE email LIKE ?').all(`%${query}%`);",
    ].join("\n"),
    tests_run: ["npm test"],
  };

  before(async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "b3-pr-autopilot-test-"));

    // Mock B3IQ API Server
    const b3iqServer = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = req.method ?? "GET";
      const rawBody = method === "POST" || method === "PATCH" ? await readBody(req) : "";
      let parsedBody: Record<string, unknown> | undefined;
      if (rawBody) {
        try {
          parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
        } catch {
          parsedBody = undefined;
        }
      }
      recordedRequests.push({ method, url: url.pathname, body: parsedBody });

      if (method === "GET" && url.pathname === "/v1/agents/harnesses") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            object: "list",
            data: [
              {
                object: "harness_kind",
                kind: "opencode",
                name: "OpenCode",
                driver: "native",
                versions: ["2.4.2"],
                default_version: "2.4.2",
                modes: ["api", "terminal"],
                auth: { node: true, key: true },
              },
              {
                object: "harness_kind",
                kind: "codex",
                name: "Codex CLI",
                driver: "native",
                versions: ["0.42.0"],
                default_version: "0.42.0",
                modes: ["api"],
                auth: { node: true, key: true },
              },
              {
                object: "harness_kind",
                kind: "claude-code",
                name: "Claude Code",
                driver: "native",
                versions: ["2.1.14"],
                default_version: "2.1.14",
                modes: ["api", "terminal"],
                auth: { node: true, key: true },
              },
            ],
            checks: {},
          }),
        );
        return;
      }

      if (method === "GET" && url.pathname === "/v1/agents") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ object: "list", data: [...createdAgents.values()] }));
        return;
      }

      if (method === "POST" && url.pathname === "/v1/agents") {
        const name = String(parsedBody?.name ?? "unnamed");
        const agent = {
          id: "agt_01test00000000000000000001",
          object: "agent",
          name,
          revision: 1,
          instances: 0,
          harness: parsedBody?.harness,
          metadata: parsedBody?.metadata,
          api: parsedBody?.api,
          egress: parsedBody?.egress,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        createdAgents.set(name, agent);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(agent));
        return;
      }

      const agentMatch = url.pathname.match(/^\/v1\/agents\/([^/]+)$/);
      if (agentMatch && method === "GET") {
        const name = decodeURIComponent(agentMatch[1]);
        const existing = createdAgents.get(name);
        if (!existing) {
          sendProblem(res, 404, "agent_not_found", "Not found");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(existing));
        return;
      }

      if (agentMatch && method === "PATCH") {
        const name = decodeURIComponent(agentMatch[1]);
        const existing = createdAgents.get(name);
        if (!existing) {
          sendProblem(res, 404, "agent_not_found", "Not found");
          return;
        }
        const updated = {
          ...existing,
          revision: Number(existing.revision ?? 1) + 1,
          harness: parsedBody?.harness ?? existing.harness,
          updated_at: new Date().toISOString(),
        };
        createdAgents.set(name, updated);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(updated));
        return;
      }

      // A turn's events, as the answer to sending it and when read again by session
      if (
        (method === "POST" && /^\/v1\/agents\/[^/]+\/instances\/[^/]+\/messages$/.test(url.pathname)) ||
        (method === "GET" && /^\/v1\/agents\/sessions\/[^/]+\/events$/.test(url.pathname))
      ) {
        const sessionId = "ses_01test00000000000000000009";
        const traceId = "abcdef0123456789abcdef0123456789";
        const finalText = "```json\n" + JSON.stringify(sampleHarnessJson, null, 2) + "\n```";

        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        });

        const sendFrame = (event: string, data: Record<string, unknown>) => {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        sendFrame("session.waking", {
          type: "session.waking",
          job_id: sessionId,
          woke_from: "warm",
          ts: new Date().toISOString(),
        });
        sendFrame("session.output", {
          type: "session.output",
          job_id: sessionId,
          data: JSON.stringify({ type: "harness.turn.started", ts: new Date().toISOString() }),
        });
        sendFrame("session.output", {
          type: "session.output",
          job_id: sessionId,
          data: JSON.stringify({
            type: "harness.tool.requested",
            tool: "bash",
            input: "npm test",
            ts: new Date().toISOString(),
          }),
        });
        sendFrame("session.output", {
          type: "session.output",
          job_id: sessionId,
          data: JSON.stringify({
            type: "harness.tool.completed",
            tool: "bash",
            status: "ok",
            output: "4 tests passed",
            duration_ms: 145,
            ts: new Date().toISOString(),
          }),
        });
        sendFrame("session.output", {
          type: "session.output",
          job_id: sessionId,
          data: JSON.stringify({
            type: "harness.model.completed",
            model: "b3os/default",
            duration_ms: 510,
            usage: { input_tokens: 1800, output_tokens: 420 },
            cost_usd: 0,
            ts: new Date().toISOString(),
          }),
        });
        sendFrame("session.output", {
          type: "session.output",
          job_id: sessionId,
          data: JSON.stringify({
            type: "harness.turn.completed",
            result: finalText,
            usage: { input_tokens: 1800, output_tokens: 420, cost_usd: 0 },
            timing: { model_ms: 510, tool_ms: 145, wall_ms: 780 },
            ts: new Date().toISOString(),
          }),
        });
        sendFrame("job.succeeded", {
          type: "job.succeeded",
          job_id: sessionId,
          job: {
            id: sessionId,
            trace_id: traceId,
            woke_from: "warm",
            status: "succeeded",
            result: finalText,
            usage: { input_tokens: 1800, output_tokens: 420, cost_usd: 0 },
            timing: { wake_ms: 35, deliver_ms: 12, harness_ms: 780 },
          },
        });
        res.end();
        return;
      }

      if (method === "GET" && /^\/v1\/agents\/sessions\/[^/]+\/trace$/.test(url.pathname)) {
        const sid = url.pathname.split("/")[4];
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            object: "agent_turn_trace",
            session_id: sid,
            agent_id: "agt_01test00000000000000000001",
            instance_id: "inst_01test0000000000000000001",
            key: "acme-api-server",
            trace_id: "abcdef0123456789abcdef0123456789",
            root_span_id: "0123456789abcdef",
            status: "succeeded",
            started_at: "2026-12-11T00:00:00.000Z",
            ended_at: "2026-12-11T00:00:00.780Z",
            duration_ms: 780,
            totals: {
              model_calls: 1,
              tool_calls: 1,
              errors: 0,
              input_tokens: 1800,
              output_tokens: 420,
              cost_usd: 0,
            },
            spans: [
              {
                span_id: "0123456789abcdef",
                parent_span_id: null,
                kind: "turn",
                name: "opencode.turn",
                source: "platform",
                started_at: "2026-12-11T00:00:00.000Z",
                duration_ms: 780,
                status: "ok",
              },
              {
                span_id: "0123456789abcde1",
                parent_span_id: "0123456789abcdef",
                kind: "tool",
                name: "bash",
                source: "harness",
                started_at: "2026-12-11T00:00:00.100Z",
                duration_ms: 145,
                status: "ok",
              },
            ],
          }),
        );
        return;
      }

      if (method === "POST" && /^\/v1\/agents\/sessions\/[^/]+\/replays$/.test(url.pathname)) {
        const sid = url.pathname.split("/")[4];
        const rplId = "rpl_01test00000000000000000077";
        const replayUrl = `https://usercontent.b3iq.app/r/${rplId}`;
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            object: "agent_replay",
            id: rplId,
            session_id: sid,
            agent: "pr-autopilot-reviewer",
            share: "conversation",
            title: parsedBody?.title ?? "PR Replay",
            index: false,
            url: replayUrl,
            embed_html: `<iframe src="${replayUrl}?embed=1" width="720" height="460"></iframe>`,
            oembed_url: `${replayUrl}/oembed.json`,
            video_id: null,
            files: {},
            bytes: 4096,
            created_at: new Date().toISOString(),
            expires_at: null,
          }),
        );
        return;
      }

      if (method === "POST" && url.pathname === "/v1/infer/chat/completions") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl_test",
            model: "b3os/default",
            choices: [
              {
                message: {
                  role: "assistant",
                  content: JSON.stringify({
                    verdict: "request_changes",
                    summary: "SQL injection risk: query interpolated directly into SQL statement.",
                    findings: [
                      {
                        severity: "critical",
                        title: "SQL injection",
                        file: "src/users.ts",
                        line: 13,
                        explanation: "Interpolated SQL string.",
                        suggestion: "Use prepared statement placeholders.",
                      },
                    ],
                    patch: "",
                    tests_run: ["npm test"], // Model claim unsupported by this tool-free path.
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 320, completion_tokens: 95 },
          }),
        );
        return;
      }

      sendProblem(res, 404, "route_not_found", `Unhandled mock B3IQ route ${method} ${url.pathname}`);
    });

    // Mock GitHub API Server
    const githubServer = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const accept = req.headers.accept ?? "";
      if (/^\/repos\/[^/]+\/[^/]+\/pulls\/\d+$/.test(url.pathname)) {
        if (accept.includes("diff")) {
          res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(
            [
              "diff --git a/src/users.ts b/src/users.ts",
              "--- a/src/users.ts",
              "+++ b/src/users.ts",
              "@@ -12,2 +12,3 @@ export function findUsers(db: Database, query: string) {",
              "+  const sql = `SELECT id FROM users WHERE email LIKE '%${query}%'`;",
              "+  return db.prepare(sql).all();",
              " }",
            ].join("\n"),
          );
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            title: "Add user search endpoint",
            body: "Implements search filter by email.",
            state: "open",
            user: { login: "octocat" },
            head: { sha: "deadbeef123456", ref: "feat/user-search" },
            base: { ref: "main", repo: { private: url.pathname.endsWith("/456") } },
            additions: 12,
            deletions: 2,
            changed_files: 1,
          }),
        );
        return;
      }
      if (/^\/repos\/[^/]+\/[^/]+\/pulls\/\d+\/files$/.test(url.pathname)) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify([
            { filename: "src/users.ts", status: "modified", additions: 12, deletions: 2, changes: 14 },
          ]),
        );
        return;
      }
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Not Found" }));
    });

    [b3iqMock, githubMock] = await Promise.all([listenServer(b3iqServer), listenServer(githubServer)]);

    const config = loadConfig({
      DATA_DIR: tempDir,
      GITHUB_API_URL: githubMock.url,
      GITHUB_WEBHOOK_SECRET: webhookSecret,
      DEFAULT_HARNESS: "opencode",
      DEFAULT_MODEL: "b3os/default",
      DEMO_MODE: "0",
    });

    store = new ReviewStore(config.dbPath);
    orchestrator = new ReviewOrchestrator(config, store, new B3IQClient(mockNode(b3iqMock.url)));
    app = createApp(config, store, orchestrator);
  });

  after(async () => {
    await orchestrator.shutdown();
    store.close();
    await Promise.all([b3iqMock.close(), githubMock.close()]);
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("serves /healthz and static assets with private no-cache headers and relative paths", async () => {
    const health = await app.request("/healthz");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("cache-control"), "private, no-cache");
    const healthJson = (await health.json()) as Record<string, unknown>;
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.db, "ok");
    assert.equal(healthJson.mode, "live");

    const htmlRes = await app.request("/");
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get("cache-control"), "private, no-cache");
    const html = await htmlRes.text();
    assert.match(html, /href="\.\/styles\.css"/);
    assert.match(html, /src="\.\/app\.js"/);

    assert.match(html, /href="\/b3iq-controls\.css"/);
    assert.match(html, /src="\/b3iq-controls\.js"[\s\S]*src="\/b3iq-activity\.js"[\s\S]*src="\.\/app\.js"/);
    for (const asset of ["/b3iq-controls.css", "/b3iq-controls.js"]) {
      const response = await app.request(asset);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type") ?? "", asset.endsWith(".js") ? /javascript/ : /text\/css/);
      await response.arrayBuffer();
    }

    const cssRes = await app.request("/styles.css");
    assert.equal(cssRes.status, 200);
    assert.equal(cssRes.headers.get("cache-control"), "private, no-cache");

    const kitRes = await app.request("/b3iq-ui.css");
    assert.equal(kitRes.status, 200);
    assert.match(kitRes.headers.get("content-type") ?? "", /text\/css/);

    for (const fontPath of ["/manrope.woff2", "/geist-mono.woff2"]) {
      const fontRes = await app.request(fontPath);
      assert.equal(fontRes.status, 200);
      assert.equal(fontRes.headers.get("content-type"), "font/woff2");
      assert.equal(fontRes.headers.get("cache-control"), "private, no-cache");
      const bytes = new Uint8Array(await fontRes.arrayBuffer());
      assert.equal(Buffer.from(bytes.subarray(0, 4)).toString("ascii"), "wOF2");
    }

    const jsRes = await app.request("/app.js");
    assert.equal(jsRes.status, 200);
    assert.equal(jsRes.headers.get("cache-control"), "private, no-cache");
    const js = await jsRes.text();
    assert.match(js, /\.\/api\/reviews/);
  });

  it("lists harnesses and provisions/updates pr-autopilot-reviewer via /v1/agents", async () => {
    const listBefore = await app.request("/api/harnesses");
    assert.equal(listBefore.status, 200);
    const beforeData = (await listBefore.json()) as { harnesses: Array<{ kind: string; available: boolean }> };
    const opencode = beforeData.harnesses.find((h) => h.kind === "opencode");
    assert.ok(opencode);
    assert.equal(opencode.available, true);

    // First call creates the agent (201)
    const first = await app.request("/api/harnesses/ensure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ harness_kind: "opencode" }),
    });
    assert.equal(first.status, 201);
    const firstJson = (await first.json()) as { action: string; agent: { name: string; revision: number } };
    assert.equal(firstJson.action, "created");
    assert.equal(firstJson.agent.name, "pr-autopilot-reviewer");
    assert.equal(firstJson.agent.revision, 1);

    // Verify B3IQ agent payload uses built-in node profile and narrowed mcp toolsets
    const createReq = recordedRequests.find((r) => r.method === "POST" && r.url === "/v1/agents");
    assert.ok(createReq?.body);
    const harnessBody = (createReq.body as Record<string, unknown>).harness as Record<string, unknown>;
    const auth = harnessBody.auth as { profiles: { default: { type: string; model: string } } };
    assert.equal(auth.profiles.default.type, "node");
    assert.equal(auth.profiles.default.model, "b3os/default");
    const mcp = harnessBody.mcp as { b3os: { toolsets: string[] } };
    assert.deepEqual(mcp.b3os.toolsets, ["infer"]);
    assert.deepEqual((createReq.body as Record<string,unknown>).api, {scopes:["infer:run"]});

    const fav = await app.request("/favicon.ico");
    assert.equal(fav.status, 204);

    // Verify pi harness without provider connection fails with crisp 422
    const piRes = await app.request("/api/harnesses/ensure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ harness_kind: "pi" }),
    });
    assert.equal(piRes.status, 422);
    const piJson = (await piRes.json()) as { code: string };
    assert.equal(piJson.code, "provider_connection_required");

    // Second call updates via PATCH (200, rev 2)
    const second = await app.request("/api/harnesses/ensure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ harness_kind: "opencode" }),
    });
    assert.equal(second.status, 200);
    const secondJson = (await second.json()) as { action: string; agent: { revision: number } };
    assert.equal(secondJson.action, "updated");
    assert.equal(secondJson.agent.revision, 2);
    const patch = recordedRequests.find(r => r.method === "PATCH");
    assert.deepEqual((patch?.body as Record<string,unknown>).api, {scopes:["infer:run"]});
  });

  it("orchestrates end-to-end PR review, streams SSE events, persists SQLite, and publishes Turn Replay", async () => {
    // Reject bad URL
    const bad = await app.request("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pr_url: "https://example.com/not-github" }),
    });
    assert.equal(bad.status, 400);

    // Launch real review
    const launch = await app.request("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pr_url: "https://github.com/acme/api-server/pull/123",
        harness_kind: "opencode",
        mode: "fix",
        focus: "SQL injection",
      }),
    });
    assert.equal(launch.status, 201);
    const launchData = (await launch.json()) as { review: ReviewRecord };
    const reviewId = launchData.review.id;
    assert.match(launchData.review.instance_key, /^acme-api-server-[0-9a-f]{24}$/);
    const setCookie = launch.headers.get("set-cookie")!;
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    const headers = { Cookie: setCookie.split(";")[0] };
    const index = await app.request("/api/reviews", { headers });
    assert.equal((await index.json() as { total: number }).total, 1);
    const stranger = { Cookie: "pr_history=" + "b".repeat(64) };
    const empty = await app.request("/api/reviews?repo=acme/api-server", { headers: stranger });
    assert.equal((await empty.json() as { total: number }).total, 0);
    for (const [suffix, method] of [["", "GET"], ["/stream", "GET"], ["/export.md", "GET"], ["", "DELETE"], ["/replay", "POST"]]) {
      const denied = await app.request("/api/reviews/" + reviewId + suffix, { method, headers: stranger });
      assert.equal(denied.status, 404, method + suffix);
    }

    // Stream SSE events until terminal review.completed
    const sseRes = await app.request(`/api/reviews/${reviewId}/stream`, { headers });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") ?? "", /text\/event-stream/);
    const sseBody = await sseRes.text();
    assert.match(sseBody, /event: harness/);
    assert.match(sseBody, /harness\.tool\.requested/);
    assert.match(sseBody, /harness\.model\.completed/);
    assert.match(sseBody, /event: review\.completed/);

    // Verify full persisted review via GET
    const getRes = await app.request(`/api/reviews/${reviewId}`, { headers });
    assert.equal(getRes.status, 200);
    const { review } = (await getRes.json()) as { review: ReviewRecord };
    assert.equal(review.status, "completed");
    assert.equal(review.verdict, "request_changes");
    assert.equal(review.pr_title, "Add user search endpoint");
    assert.ok(review.input);
    assert.equal(review.input.source, "github");
    assert.equal(review.input.truncated, false);
    assert.ok(review.input.diff.includes("+  return db.prepare(sql).all()"));
    assert.notEqual(review.input.diff, review.patch_diff);
    assert.equal(review.findings[0].input_row, 6);
    assert.equal(review.findings[1].input_row, null);
    assert.equal(store.listReviews().find(r => r.id === reviewId)?.input, undefined);
    assert.equal(review.findings.length, 2);
    assert.equal(review.findings[0].severity, "critical");
    assert.match(review.patch_diff, /diff --git a\/src\/users\.ts/);
    assert.equal(review.session_id, "ses_01test00000000000000000009");
    assert.equal(review.woke_from, "warm");
    assert.ok(review.trace && review.trace.spans.length === 2);
    assert.equal(review.usage.input_tokens, 1800);
    assert.equal(review.usage.output_tokens, 420);

    // Publish shareable B3IQ Turn Replay
    const replayRes = await app.request(`/api/reviews/${reviewId}/replay`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(replayRes.status, 201);
    const replayJson = (await replayRes.json()) as {
      replay: { id: string; url: string };
      review: ReviewRecord;
    };
    assert.match(replayJson.replay.url, /^https:\/\/usercontent\.b3iq\.app\/r\/rpl_/);
    assert.equal(replayJson.review.replay_url, replayJson.replay.url);

    // Verify Markdown export includes replay link & patch
    const mdRes = await app.request(`/api/reviews/${reviewId}/export.md`, { headers });
    assert.equal(mdRes.status, 200);
    const mdText = await mdRes.text();
    assert.match(mdText, /SQL injection in findUsers/);
    assert.match(mdText, /## Proposed Patch/);
    assert.doesNotMatch(formatReviewMarkdown({ ...review, mode: "review" }), /## Proposed Patch/);
    assert.ok(mdText.includes(review.input.sha256));
    assert.match(mdText, /unverified/);
    assert.match(mdText, /Input row 6/);
    assert.match(mdText, /usercontent\.b3iq\.app/);

    // Verify durability by opening a second independent ReviewStore on the same SQLite file
    const reopened = new ReviewStore(path.join(tempDir, "pr-autopilot.db"));
    try {
      const persisted = reopened.getReview(reviewId, true);
      assert.ok(persisted);
      assert.equal(persisted.replay_url, replayJson.replay.url);
      assert.deepEqual(persisted.input, review.input);
      // A legacy row may contain the model's echoed input instead of a proposal.
      reopened.updateReview(reviewId, { patch_diff: review.input.diff });
      assert.equal(reopened.getReview(reviewId)?.patch_diff, "");
      assert.equal(reopened.listReviews().find(r => r.id === reviewId)?.patch_diff, "");
      assert.ok((persisted.events?.length ?? 0) >= 5);
    } finally {
      reopened.close();
    }
  });

  it("follows a turn that was already sent from its session's events", async () => {
    const seen: string[] = [];
    const turn = await new B3IQClient(mockNode(b3iqMock.url)).streamExistingSession(
      "ses_01test00000000000000000009",
      (event) => seen.push(event.type),
    );
    assert.deepEqual(seen, [
      "session.waking",
      "harness.turn.started",
      "harness.tool.requested",
      "harness.tool.completed",
      "harness.model.completed",
      "harness.turn.completed",
      "job.succeeded",
    ]);
    assert.equal(turn.status, "succeeded");
    assert.equal(turn.session_id, "ses_01test00000000000000000009");
    assert.equal(turn.trace_id, "abcdef0123456789abcdef0123456789");
    assert.equal(turn.woke_from, "warm");
    assert.match(turn.result_text, /SQL injection in findUsers/);
    assert.deepEqual(turn.timing, { model_ms: 510, tool_ms: 145, wall_ms: 780, wake_ms: 35, deliver_ms: 12, harness_ms: 780 });
    assert.equal(turn.usage.input_tokens, 1800);
    assert.equal(turn.usage.output_tokens, 420);
    assert.equal(turn.usage.model_calls, 1);
    assert.equal(turn.usage.tool_calls, 1);
  });

  it("verifies GitHub webhook HMAC-SHA256 signatures and triggers reviews on pull_request opened", async () => {
    const payload = JSON.stringify({
      action: "opened",
      number: 77,
      repository: { full_name: "acme/api-server" },
      pull_request: {
        number: 77,
        title: "Harden webhook auth",
        html_url: "https://github.com/acme/api-server/pull/77",
        draft: false,
      },
    });

    // Reject bad signature
    const badSig = await app.request("/api/webhooks/github", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GitHub-Event": "pull_request",
        "X-Hub-Signature-256": "sha256=" + "f".repeat(64),
      },
      body: payload,
    });
    assert.equal(badSig.status, 401);

    // Valid signature triggers 202
    const goodSig = "sha256=" + createHmac("sha256", webhookSecret).update(payload).digest("hex");
    const accepted = await app.request("/api/webhooks/github", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GitHub-Event": "pull_request",
        "X-GitHub-Delivery": "deliv-123",
        "X-Hub-Signature-256": goodSig,
      },
      body: payload,
    });
    assert.equal(accepted.status, 202);
    const acceptedJson = (await accepted.json()) as { accepted: boolean; review_id: string };
    assert.equal(acceptedJson.accepted, true);

    const finished = await orchestrator.waitForReview(acceptedJson.review_id);
    assert.ok(finished);
    assert.equal(finished.status, "completed");
    assert.equal(finished.source, "webhook");
    assert.equal(finished.mode, "review");
    assert.equal(finished.patch_diff, "");
    assert.doesNotMatch(formatReviewMarkdown(finished), /## Proposed Patch/);

    // Ping event ignored cleanly
    const pingBody = JSON.stringify({ zen: "Keep it simple." });
    const pingSig = "sha256=" + createHmac("sha256", webhookSecret).update(pingBody).digest("hex");
    const pingRes = await app.request("/api/webhooks/github", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GitHub-Event": "ping",
        "X-Hub-Signature-256": pingSig,
      },
      body: pingBody,
    });
    assert.equal(pingRes.status, 200);
    const pingJson = (await pingRes.json()) as { ignored: boolean; reason: string };
    assert.equal(pingJson.ignored, true);
    assert.equal(pingJson.reason, "ping");
  });

  it("keeps pasted changes out of shared history and labels evidence from direct inference", async () => {
    const count = store.listReviews().length;
    const diff = "--- a/src/users.ts\r\n+++ b/src/users.ts\r\n@@ -13 +13 @@\r\n-old\r\n+unique_local_content\r\n";
    const res = await app.request("/api/review-diff", { method: "POST", body: JSON.stringify({ diff }) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    const { review } = await res.json() as { review: ReviewRecord };
    assert.equal(review.input?.diff, diff);
    assert.equal(review.input?.source, "paste");
    assert.deepEqual(review.tests_run, []);
    assert.equal(review.findings[0].input_row, 5);
    assert.equal(review.id, undefined);
    assert.equal(store.listReviews().length, count);
    assert.equal(JSON.stringify(store.listReviews()).includes("unique_local_content"), false);
    for (const bad of ["plain text", diff + 'const password = "test-value-only"']) {
      const invalid = await app.request("/api/review-diff", { method: "POST", body: JSON.stringify({ diff: bad }) });
      assert.equal(invalid.status, 400);
    }
  });

  it("can inspect a local sample in live mode without sending a turn or keeping form input", async () => {
    const res = await app.request("/api/reviews", { method: "POST", body: JSON.stringify({ sample: true, mode: "fix", focus: "note" }) });
    assert.equal(res.status, 201);
    const { review } = await res.json() as { review: ReviewRecord };
    const result = await orchestrator.waitForReview(review.id);
    assert.equal(result?.input?.source, "sample");
    assert.deepEqual(result?.tests_run, []);
    assert.ok(!store.getEvents(review.id).some(e => e.tool_input?.includes("npm test")));
    assert.doesNotMatch(JSON.stringify(result?.trace), /npm test/);
    const row = result!.findings[0].input_row!;
    assert.equal(result!.input!.diff.split("\n")[row - 1], "+  return items.slice(start, start + size - 1);");
    assert.equal(result?.focus, "");
    assert.ok(result?.patch_diff);
    await assert.rejects(orchestrator.publishReplay(review.id), /Sample reviews/);
  });

  it("blocks private source and credential-like focus before sharing evidence", async () => {
    const pr_url = "https://github.com/acme/api-server/pull/456";
    assert.equal(extractWebhookPr("pull_request", {
      action: "opened", repository: { private: true }, pull_request: { html_url: pr_url },
    }).ignoredReason, "private_repository");
    const started = orchestrator.startReview({ pr_url });
    const result = await orchestrator.waitForReview(started.id);
    assert.equal(result?.status, "failed");
    assert.equal(result?.error_code, "private_repository");
    assert.equal(result?.input, undefined);
    assert.equal(result?.raw_output, "");
    assert.throws(() => orchestrator.startReview({ pr_url, focus: 'api_key = "test-value-only"' }), /credential/);
  });

  it("evaluates PR diffs through POST /api/eval", async () => {
    const evalRes = await app.request("/api/eval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pr_title: "Add user search endpoint",
        repo: "acme/api-server",
        mode: "fix",
        diff: "diff --git a/src/users.ts b/src/users.ts\n+const sql = `SELECT * FROM users WHERE email='${query}'`;",
      }),
    });
    assert.equal(evalRes.status, 200);
    const evalJson = (await evalRes.json()) as { status: string; summary: string; findings: unknown[] };
    assert.equal(evalJson.status, "completed");
    assert.match(evalJson.summary, /SQL injection/i);
    assert.ok(evalJson.findings.length >= 1);
  });

  it("returns honest 503 error instead of faking data when B3IQ gateway is unreachable in live mode", async () => {
    const offlineDir = mkdtempSync(path.join(tmpdir(), "b3-pr-autopilot-offline-"));
    const offlineConfig = loadConfig({
      DATA_DIR: offlineDir,
      DEMO_MODE: "0",
    });
    const offlineStore = new ReviewStore(offlineConfig.dbPath);
    const offlineClient = new B3IQClient(mockNode("http://127.0.0.1:1", { maxRetries: 0 }));
    const offlineOrch = new ReviewOrchestrator(offlineConfig, offlineStore, offlineClient);
    const offlineApp = createApp(offlineConfig, offlineStore, offlineOrch);

    try {
      const res = await offlineApp.request("/api/harnesses");
      assert.equal(res.status, 503);
      const body = (await res.json()) as { code: string; error: string };
      assert.equal(body.code, "b3iq_unreachable");
      assert.match(body.error, /Unable to reach B3IQ gateway/);
    } finally {
      await offlineOrch.shutdown();
      offlineStore.close();
      rmSync(offlineDir, { recursive: true, force: true });
    }
  });

  it("creates only on agent_not_found and limits harness diagnostics to public fields", async () => {
    const calls: string[] = [];
    let scenario = "feature_not_enabled";
    const handle = await listenServer(http.createServer(async (req, res) => {
      await readBody(req);
      calls.push(req.method!);
      res.setHeader("Connection", "close");
      res.setHeader("x-request-id", "private-canary");
      if (req.method === "GET" && scenario === "different_app") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({name:"pr-autopilot-reviewer", metadata:{app:"other"},harness:{kind:"opencode"}}));
        return;
      }
      if (req.method === "GET" && scenario === "existing") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({name:"pr-autopilot-reviewer", revision:1, metadata:{app:"pr-autopilot"},harness:{kind:"opencode"}}));
        return;
      }
      if (req.method === "PATCH" || req.method === "POST") {
        sendProblem(res, 403, "forbidden", "private-canary", {reason:"scope_escalation", instance:"private-canary"});
        return;
      }
      if (scenario === "personal") {
        sendProblem(res, 403, "harness_personal_agent", "private-canary", {instance:"private-canary"});
        return;
      }
      sendProblem(res, 404, scenario, "private-canary", {reason:"private-canary", instance:"private-canary"});
    }));
    const cfg = loadConfig({ DEMO_MODE:"0" });
    const db = new ReviewStore(":memory:");
    const orch = new ReviewOrchestrator(cfg, db, new B3IQClient(mockNode(handle.url)));
    const api = createApp(cfg, db, orch);
    try {
      scenario = "different_app";
      const refused = await api.request("/api/harnesses/ensure", {method:"POST"});
      assert.equal(refused.status,403);
      assert.equal(calls.join(" "),"GET");
      for (const [lookup, methods, operation, expected] of [
        ["feature_not_enabled", "GET", "Look up agent", "feature_not_enabled"],
        ["route_not_found", "GET", "Look up agent", "route_not_found"],
        ["private-canary", "GET", "Look up agent", "http_404"],
        ["personal", "GET", "Look up agent", "harness_personal_agent"],
        ["agent_not_found", "GET POST", "Create agent", "forbidden"],
        ["existing", "GET PATCH", "Update agent", "forbidden"],
      ]) {
        calls.length = 0;
        scenario = lookup;
        const res = await api.request("/api/harnesses/ensure", {method:"POST"});
        assert.equal(calls.join(" "), methods);
        const data = await res.json() as { code:string; harness_issue:{ operation:string; code:string; status:number; reason?:string } };
        assert.equal(data.code, expected);
        assert.equal(data.harness_issue.code, expected);
        assert.equal(data.harness_issue.status, res.status);
        assert.equal(data.harness_issue.operation, operation);
        if (expected === "forbidden") assert.equal(data.harness_issue.reason, "scope_escalation");
        assert.doesNotMatch(JSON.stringify(data), /private-canary/);
      }
    } finally {
      await orch.shutdown();
      db.close();
      await handle.close();
    }
  });

  it("retries a busy API (429/503), skips 403/404, sends no key to the node, and falls back to direct inference", async () => {
    let agentListAttempts = 0;
    let cancelAttempts = 0;
    let retryTestCalls = 0;
    const seenAuth: Array<string | undefined> = [];

    const fallbackServer = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("Connection", "close");
      seenAuth.push(req.headers.authorization);
      if (url.pathname === "/v1/agents/sessions/ses_busy/cancel") {
        cancelAttempts += 1;
        sendProblem(res, 429, "concurrency_limited", "max runs active", {}, { "Retry-After": "0" });
        return;
      }
      if (url.pathname === "/v1/agents/harnesses" || url.pathname === "/v1/agents" || url.pathname.startsWith("/v1/agents/")) {
        agentListAttempts += 1;
        sendProblem(res, 403, "feature_disabled", "Harnesses disabled for org");
        return;
      }
      if (url.pathname === "/v1/infer/chat/completions") {
        retryTestCalls += 1;
        if (retryTestCalls === 1) {
          res.writeHead(503, { "Content-Type": "application/json", "Retry-After": "0" });
          res.end(JSON.stringify({ error: { code: "node_unavailable", message: "warming" } }));
          return;
        }
        if (retryTestCalls === 2) {
          res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "0" });
          res.end(JSON.stringify({ error: { code: "concurrency_limited", message: "busy" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            model: "b3os/default",
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    verdict: "request_changes",
                    summary: "Direct inference fallback caught SQL injection.",
                    findings: [
                      {
                        severity: "critical",
                        title: "SQL injection",
                        file: "src/users.ts",
                        line: 13,
                        explanation: "Interpolated SQL query.",
                        suggestion: "Use bound parameters.",
                      },
                    ],
                    patch: "",
                    tests_run: ["npm test"], // Model claim unsupported by this tool-free path.
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 210, completion_tokens: 80 },
          }),
        );
        return;
      }
      sendProblem(res, 404, "route_not_found", "missing");
    });

    const handle = await listenServer(fallbackServer);
    const fbDir = mkdtempSync(path.join(tmpdir(), "b3-pr-autopilot-fb-"));
    const fbConfig = loadConfig({
      DATA_DIR: fbDir,
      GITHUB_API_URL: githubMock.url,
      DEMO_MODE: "0",
    });
    const fbStore = new ReviewStore(fbConfig.dbPath);
    const fbClient = new B3IQClient(mockNode(handle.url));
    const fbOrch = new ReviewOrchestrator(fbConfig, fbStore, fbClient);
    const fbApp = createApp(fbConfig, fbStore, fbOrch);

    try {
      // GET /api/harnesses returns 200 with harnesses_enabled: false instead of 502
      const hRes = await fbApp.request("/api/harnesses");
      assert.equal(hRes.status, 200);
      const hJson = (await hRes.json()) as { harnesses_enabled: boolean; notice: string };
      assert.equal(hJson.harnesses_enabled, false);
      assert.match(hJson.notice, /falling back to direct inference/i);
      // 403 must NOT be retried (at most 1 attempt per parallel call)
      assert.ok(agentListAttempts >= 1 && agentListAttempts <= 2);

      // Launching a PR review gracefully falls back to direct inference & retries 503 + 429
      const launch = await fbApp.request("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pr_url: "https://github.com/acme/api-server/pull/123" }),
      });
      assert.equal(launch.status, 201);
      const { review } = (await launch.json()) as { review: ReviewRecord };
      const finished = await fbOrch.waitForReview(review.id);
      assert.ok(finished);
      assert.equal(finished.status, "completed");
      assert.equal(finished.verdict, "request_changes");
      assert.match(finished.summary, /Direct inference fallback/);
      assert.deepEqual(finished.tests_run, []);
      assert.equal(finished.input?.source, "github");
      assert.equal(retryTestCalls, 3);
      const fallback = finished.events?.find(event => event.type === "autopilot.harness.fallback");
      assert.equal(fallback?.harness_issue?.operation, "Look up agent");
      assert.equal(fallback?.harness_issue?.status, 403);
      assert.equal(fallback?.harness_issue?.code, "feature_disabled");
      assert.match(fallback?.summary || "", /HTTP 403.*feature_disabled/);
      assert.doesNotMatch(fallback?.summary || "", /Harnesses disabled for org/);

      // A 429 concurrency_limited that outlasts three retries surfaces clear human-readable text
      await assert.rejects(
        () => fbClient.cancelSession("ses_busy"),
        (err: unknown) => {
          assert.ok(err instanceof B3IQError);
          assert.equal(err.status, 429);
          assert.match(err.message, /concurrency limit/i);
          return true;
        },
      );
      assert.equal(cancelAttempts, 4);
      // The node's own API takes no key: the service's grant decides what it may call.
      assert.ok(seenAuth.length > 0 && seenAuth.every((h) => h === undefined));
    } finally {
      await fbOrch.shutdown();
      fbStore.close();
      await handle.close();
      rmSync(fbDir, { recursive: true, force: true });
    }
  });
});
