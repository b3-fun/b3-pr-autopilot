import { readFileSync } from "node:fs";
import path from "node:path";
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { createHash, randomBytes } from "node:crypto";
import { streamSSE } from "hono/streaming";
import { B3IQError } from "./b3iq.ts";
import { normalizeHarnessKind, type AppConfig } from "./config.ts";
import type { ReviewStore } from "./db.ts";
import { extractWebhookPr, GitHubError, verifyGitHubSignature } from "./github.ts";
import type { ReviewOrchestrator } from "./orchestrator.ts";
import { formatReviewMarkdown } from "./parser.ts";
import type { ReviewMode } from "./types.ts";

const STATIC_FILES: Record<string, { file: string; contentType: string; binary?: boolean }> = {
  "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/b3iq-ui.css": { file: "b3iq-ui.css", contentType: "text/css; charset=utf-8" },
  "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" },
  "/b3iq-activity.js": { file: "b3iq-activity.js", contentType: "application/javascript; charset=utf-8" },

  "/app.js": { file: "app.js", contentType: "application/javascript; charset=utf-8" },
  "/manrope.woff2": { file: "manrope.woff2", contentType: "font/woff2", binary: true },
  "/geist-mono.woff2": { file: "geist-mono.woff2", contentType: "font/woff2", binary: true },
};

function errorResponse(err: unknown): { status: number; body: Record<string, unknown> } {
  if (err instanceof B3IQError) {
    return {
      status: err.status >= 400 && err.status < 600 ? err.status : 502,
      body: {
        error: err.message,
        code: err.code,
        upstream_status: err.status,
        ...(err.harnessIssue ? { harness_issue: err.harnessIssue } : {}),
        ...(err.hint ? { hint: err.hint } : {}),
        ...(err.requestId ? { request_id: err.requestId } : {}),
      },
    };
  }
  if (err instanceof GitHubError) {
    return {
      status: err.status >= 400 && err.status < 600 ? err.status : 502,
      body: {
        error: err.message,
        code: err.code,
        ...(err.hint ? { hint: err.hint } : {}),
      },
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    status: 500,
    body: {
      error: message,
      code: "internal_error",
    },
  };
}

// Keep only a digest in SQLite. Rows from before browser ownership was
// introduced remain on disk and are deliberately absent from public routes.
function reviewOwner(c: Context, create = false): string {
  let key = getCookie(c, "pr_history");
  if (!key || !/^[0-9a-f]{64}$/.test(key)) {
    if (!create) return "";
    key = randomBytes(32).toString("hex");
    setCookie(c, "pr_history", key, {
      path: "/", httpOnly: true, sameSite: "Strict", maxAge: 60 * 60 * 24 * 30,
      secure: new URL(c.req.url).protocol === "https:" || c.req.header("x-forwarded-proto") === "https",
    });
  }
  return createHash("sha256").update(key).digest("hex");
}

export function createApp(
  config: AppConfig,
  store: ReviewStore,
  orchestrator: ReviewOrchestrator,
): Hono {
  const app = new Hono();

  // Prevent shared edge caches from poisoning dynamic API responses or static assets behind B3IQ proxies
  app.use("*", async (c, next) => {
    await next();
    if (!c.res.headers.has("Cache-Control")) {
      c.header("Cache-Control", "private, no-cache");
    }
    c.header("X-Content-Type-Options", "nosniff");
  });

  // Healthcheck
  app.get("/healthz", (c) => {
    const dbOk = store.ping();
    return c.json(
      {
        ok: dbOk,
        app: "b3-pr-autopilot",
        version: "1.0.0",
        db: dbOk ? "ok" : "error",
        mode: config.demoMode ? "demo" : "live",
        b3iq_api_url: config.b3iqApiUrl,
        default_harness: config.defaultHarness,
        default_model: config.defaultModel,
        webhook_signature_required: Boolean(config.githubWebhookSecret),
      },
      dbOk ? 200 : 503,
    );
  });

  // Harnesses catalog + provisioned agents
  app.get("/api/harnesses", async (c) => {
    try {
      const data = await orchestrator.listHarnesses(c.req.raw.signal);
      return c.json(data, 200);
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(
        {
          ...mapped.body,
          harnesses: [],
          agents: [],
          mode: config.demoMode ? "demo" : "live",
          default_harness: config.defaultHarness,
          default_model: config.defaultModel,
        },
        mapped.status as 400 | 401 | 403 | 404 | 429 | 500 | 502 | 503,
      );
    }
  });

  // Create or update the managed harness agent
  app.post("/api/harnesses/ensure", async (c) => {
    let body: Record<string, unknown> = {};
    try {
      const text = await c.req.text();
      if (text.trim()) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return c.json({ error: "Invalid JSON request body.", code: "invalid_json" }, 400);
    }

    try {
      const res = await orchestrator.ensureHarness(
        {
          name: typeof body.name === "string" ? body.name : undefined,
          harness_kind: typeof body.harness_kind === "string"
            ? normalizeHarnessKind(body.harness_kind, config.defaultHarness)
            : undefined,
          model: typeof body.model === "string" ? body.model : undefined,
          permissions: body.permissions === "plan" ? "plan" : "auto",
          provider_connection: typeof body.provider_connection === "string" ? body.provider_connection : undefined,
          provider: typeof body.provider === "string" ? body.provider : undefined,
        },
        c.req.raw.signal,
      );
      return c.json(res, res.action === "created" ? 201 : 200);
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 401 | 403 | 404 | 422 | 429 | 500 | 502 | 503);
    }
  });

  app.post("/api/review-diff", async (c) => {
    c.header("Cache-Control", "private, no-store");
    const body = await c.req.json().catch(() => null);
    if (typeof body?.diff !== "string") return c.json({ error: "A diff is required." }, 400);
    try {
      const review = await orchestrator.reviewPasted(
        body.diff, body.mode === "fix" ? "fix" : "review",
        typeof body.focus === "string" ? body.focus : "", c.req.raw.signal,
      );
      return c.json({ review });
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 500);
    }
  });

  app.use("/api/reviews/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "private, no-store, no-transform");
  });

  // Apply the same check to detail, stream, export, deletion and replay.
  app.use("/api/reviews/:id/*", async (c, next) => {
    if (!store.isOwner(c.req.param("id"), reviewOwner(c))) {
      return c.json({ error: "Review not found.", code: "review_not_found" }, 404);
    }
    await next();
  });

  // Launch a new PR review
  app.post("/api/reviews", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: "Invalid JSON request body.", code: "invalid_json" }, 400);
    }

    const sample = body?.sample === true || config.demoMode;
    const prUrl = body?.sample === true ? "https://github.com/sample/catalog/pull/42" : typeof body?.pr_url === "string" ? body.pr_url.trim() : "";
    if (!prUrl) {
      return c.json({ error: "pr_url is required.", code: "missing_pr_url" }, 400);
    }

    const harnessKind = normalizeHarnessKind(body.harness_kind, config.defaultHarness);
    const mode: ReviewMode = body.mode === "fix" ? "fix" : "review";
    const focus = typeof body.focus === "string" ? body.focus : "";
    const model = typeof body.model === "string" ? body.model : undefined;

    try {
      const owner = reviewOwner(c, true);
      const review = orchestrator.startReview({
        pr_url: prUrl,
        sample,
        owner,
        harness_kind: harnessKind,
        mode,
        focus: sample ? "" : focus,
        model: sample ? undefined : model,
        source: body.source === "api" ? "api" : "ui",
      });
      store.setOwner(review.id, owner);
      return c.json({ review }, 201);
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 404 | 500);
    }
  });

  // List persisted reviews
  app.get("/api/reviews", (c) => {
    const limitRaw = Number(c.req.query("limit") ?? "50");
    const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
    const repo = c.req.query("repo")?.trim() || undefined;
    const reviews = store.listReviews(limit, repo, reviewOwner(c));
    return c.json({ reviews, total: reviews.length });
  });

  // Get a single review (with events, findings, patch, trace, replay)
  app.get("/api/reviews/:id", (c) => {
    const id = c.req.param("id");
    const review = store.getReview(id, true);
    if (!review) {
      return c.json({ error: `Review "${id}" not found.`, code: "review_not_found" }, 404);
    }
    return c.json({ review });
  });

  // Export review as Markdown
  app.get("/api/reviews/:id/export.md", (c) => {
    const id = c.req.param("id");
    const review = store.getReview(id, false);
    if (!review) {
      return c.json({ error: `Review "${id}" not found.`, code: "review_not_found" }, 404);
    }
    const md = formatReviewMarkdown(review);
    c.header("Content-Type", "text/markdown; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="${review.repo_name}-pr-${review.pr_number}-review.md"`);
    return c.body(md);
  });

  // Delete a persisted review (cancel any active run first)
  app.delete("/api/reviews/:id", async (c) => {
    const id = c.req.param("id");
    await orchestrator.cancelReview(id);
    let deleted = false;
    try {
      deleted = store.deleteReview(id);
    } finally {
      orchestrator.clearDeletedFlag(id);
    }
    if (!deleted) {
      return c.json({ error: `Review "${id}" not found.`, code: "review_not_found" }, 404);
    }
    return c.json({ deleted: true, id });
  });

  // Stream live harness events + review completion over SSE
  app.get("/api/reviews/:id/stream", (c) => {
    const id = c.req.param("id");
    const existing = store.getReview(id, false);
    if (!existing) {
      return c.json({ error: `Review "${id}" not found.`, code: "review_not_found" }, 404);
    }

    const lastEventIdHeader = c.req.header("Last-Event-ID") ?? c.req.query("after_seq") ?? "0";
    const afterSeq = Number.isFinite(Number(lastEventIdHeader)) ? Math.max(0, Math.trunc(Number(lastEventIdHeader))) : 0;

    c.header("Cache-Control", "private, no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      // 1. Replay persisted events first
      const backlog = store.getEvents(id, afterSeq);
      let lastSentSeq = afterSeq;
      for (const ev of backlog) {
        await stream.writeSSE({
          id: String(ev.seq),
          event: "harness",
          data: JSON.stringify(ev),
        });
        lastSentSeq = Math.max(lastSentSeq, ev.seq);
      }

      // 2. Check if already terminal
      const latest = store.getReview(id, true);
      if (latest && (latest.status === "completed" || latest.status === "failed" || latest.status === "canceled")) {
        await stream.writeSSE({
          event: latest.status === "failed" ? "review.failed" : "review.completed",
          data: JSON.stringify(latest),
        });
        return;
      }

      // 3. Subscribe to live updates until terminal or client disconnect
      await new Promise<void>((resolve) => {
        let finished = false;
        let writeChain = Promise.resolve();

        const done = () => {
          if (finished) return;
          finished = true;
          clearInterval(heartbeat);
          unsubscribe();
          resolve();
        };

        const unsubscribe = orchestrator.subscribe(id, (packet) => {
          writeChain = writeChain
            .then(async () => {
              if (finished) return;
              if (packet.event === "harness") {
                if (packet.data.seq <= lastSentSeq) return;
                lastSentSeq = packet.data.seq;
                await stream.writeSSE({
                  id: String(packet.data.seq),
                  event: "harness",
                  data: JSON.stringify(packet.data),
                });
              } else {
                await stream.writeSSE({
                  event: packet.event,
                  data: JSON.stringify(packet.data),
                });
                if (packet.event === "review.completed" || packet.event === "review.failed") {
                  done();
                }
              }
            })
            .catch(() => done());
        });

        const heartbeat = setInterval(() => {
          writeChain = writeChain
            .then(async () => {
              if (finished) return;
              await stream.writeSSE({ event: "ping", data: JSON.stringify({ ts: new Date().toISOString() }) });
            })
            .catch(() => done());
        }, 15_000);

        stream.onAbort(() => done());
      });
    });
  });

  // Publish a shareable B3IQ Turn Replay URL for a completed review
  app.post("/api/reviews/:id/replay", async (c) => {
    const id = c.req.param("id");
    let body: Record<string, unknown> = {};
    try {
      const text = await c.req.text();
      if (text.trim()) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return c.json({ error: "Invalid JSON request body.", code: "invalid_json" }, 400);
    }

    try {
      const result = await orchestrator.publishReplay(
        id,
        {
          title: typeof body.title === "string" ? body.title : undefined,
          share: typeof body.share === "string" ? body.share : undefined,
        },
        c.req.raw.signal,
      );
      return c.json(result, 201);
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 404 | 409 | 500 | 502 | 503);
    }
  });

  // GitHub webhook endpoint with HMAC-SHA256 verification
  app.post("/api/webhooks/github", async (c) => {
    if (!config.githubWebhookSecret) {
      return c.json({ error: "Webhook signing is not configured.", code: "webhook_disabled" }, 403);
    }
    const rawBody = await c.req.text();
    const signature = c.req.header("X-Hub-Signature-256");
    const eventName = c.req.header("X-GitHub-Event");
    const deliveryId = c.req.header("X-GitHub-Delivery") ?? "";

    if (config.githubWebhookSecret) {
      const valid = verifyGitHubSignature(rawBody, signature, config.githubWebhookSecret);
      if (!valid) {
        return c.json(
          { error: "Invalid or missing X-Hub-Signature-256 signature.", code: "invalid_signature" },
          401,
        );
      }
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return c.json({ error: "Invalid webhook JSON payload.", code: "invalid_json" }, 400);
    }

    const { trigger, ignoredReason } = extractWebhookPr(eventName, payload);
    if (!trigger) {
      return c.json({ accepted: false, ignored: true, reason: ignoredReason, delivery_id: deliveryId }, 200);
    }

    try {
      const owner = reviewOwner(c, true);
      const review = orchestrator.startReview({
        owner,
        pr_url: trigger.pr_url,
        harness_kind: config.defaultHarness,
        mode: "review",
        source: "webhook",
      });
      store.setOwner(review.id, owner);
      return c.json(
        {
          accepted: true,
          action: trigger.action,
          delivery_id: deliveryId,
          review_id: review.id,
          review,
        },
        202,
      );
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 500);
    }
  });

  // Eval endpoint wired in b3iq.yaml `evals[].call`
  app.post("/api/eval", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: "Invalid JSON request body.", code: "invalid_json" }, 400);
    }

    try {
      const result = await orchestrator.runEvalCase(
        {
          pr_title: typeof body.pr_title === "string" ? body.pr_title : undefined,
          repo: typeof body.repo === "string" ? body.repo : undefined,
          mode: body.mode === "fix" ? "fix" : "review",
          diff: typeof body.diff === "string" ? body.diff : undefined,
          focus: typeof body.focus === "string" ? body.focus : undefined,
        },
        c.req.raw.signal,
      );
      return c.json(result, 200);
    } catch (err) {
      const mapped = errorResponse(err);
      return c.json(mapped.body, mapped.status as 400 | 500 | 502 | 503);
    }
  });

  // Favicon route to prevent 404 browser console errors
  app.get("/favicon.ico", (c) => c.body(null, 204));

  // Static UI assets served with private, no-cache headers
  for (const [routePath, meta] of Object.entries(STATIC_FILES)) {
    app.get(routePath, (c) => {
      const fullPath = path.join(config.publicDir, meta.file);
      c.header("Content-Type", meta.contentType);
      c.header("Cache-Control", "private, no-cache");
      if (meta.binary) {
        const bytes = new Uint8Array(readFileSync(fullPath));
        return c.body(bytes, 200);
      }
      const content = readFileSync(fullPath, "utf8");
      return c.body(content, 200);
    });
  }

  return app;
}
