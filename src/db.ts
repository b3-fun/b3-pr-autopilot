import { proposedPatch } from "./evidence.ts";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  HarnessEventRecord,
  HarnessKind,
  ReviewFinding,
  ReviewInput,
  ReviewMode,
  ReviewRecord,
  ReviewStatus,
  ReviewTiming,
  ReviewUsage,
  ReviewVerdict,
  TurnTrace,
} from "./types.ts";

export interface CreateReviewRowInput {
  id: string;
  pr_url: string;
  repo_owner: string;
  repo_name: string;
  repo_slug: string;
  pr_number: number;
  pr_title: string;
  pr_author: string;
  pr_head_sha: string;
  pr_base_ref: string;
  pr_head_ref: string;
  additions: number;
  deletions: number;
  changed_files: number;
  harness_kind: HarnessKind;
  agent_name: string;
  instance_key: string;
  model: string;
  mode: ReviewMode;
  focus: string;
  status: ReviewStatus;
  source: "ui" | "api" | "webhook";
  created_at: string;
}

export interface UpdateReviewPatch {
  input?: ReviewInput;
  pr_title?: string;
  pr_author?: string;
  pr_head_sha?: string;
  pr_base_ref?: string;
  pr_head_ref?: string;
  additions?: number;
  deletions?: number;
  changed_files?: number;
  agent_name?: string;
  model?: string;
  status?: ReviewStatus;
  verdict?: ReviewVerdict | null;
  summary?: string;
  findings?: ReviewFinding[];
  patch_diff?: string;
  raw_output?: string;
  tests_run?: string[];
  session_id?: string | null;
  trace_id?: string | null;
  woke_from?: string | null;
  trace?: TurnTrace | null;
  usage?: ReviewUsage;
  timing?: ReviewTiming;
  replay_id?: string | null;
  replay_url?: string | null;
  replay_embed_html?: string | null;
  replay_published_at?: string | null;
  error_message?: string | null;
  error_code?: string | null;
  completed_at?: string | null;
}

const EMPTY_USAGE: ReviewUsage = {
  input_tokens: 0,
  output_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  reasoning_tokens: 0,
  cost_usd: 0,
  model_calls: 0,
  tool_calls: 0,
};

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class ReviewStore {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        pr_url TEXT NOT NULL,
        repo_owner TEXT NOT NULL,
        repo_name TEXT NOT NULL,
        repo_slug TEXT NOT NULL,
        pr_number INTEGER NOT NULL,
        pr_title TEXT NOT NULL DEFAULT '',
        pr_author TEXT NOT NULL DEFAULT '',
        pr_head_sha TEXT NOT NULL DEFAULT '',
        pr_base_ref TEXT NOT NULL DEFAULT '',
        pr_head_ref TEXT NOT NULL DEFAULT '',
        additions INTEGER NOT NULL DEFAULT 0,
        deletions INTEGER NOT NULL DEFAULT 0,
        changed_files INTEGER NOT NULL DEFAULT 0,
        harness_kind TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        instance_key TEXT NOT NULL,
        model TEXT NOT NULL,
        mode TEXT NOT NULL,
        focus TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        verdict TEXT,
        summary TEXT NOT NULL DEFAULT '',
        findings_json TEXT NOT NULL DEFAULT '[]',
        patch_diff TEXT NOT NULL DEFAULT '',
        raw_output TEXT NOT NULL DEFAULT '',
        tests_run_json TEXT NOT NULL DEFAULT '[]',
        session_id TEXT,
        trace_id TEXT,
        woke_from TEXT,
        trace_json TEXT,
        usage_json TEXT NOT NULL DEFAULT '{}',
        timing_json TEXT NOT NULL DEFAULT '{}',
        replay_id TEXT,
        replay_url TEXT,
        replay_embed_html TEXT,
        replay_published_at TEXT,
        error_message TEXT,
        error_code TEXT,
        source TEXT NOT NULL DEFAULT 'ui',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS review_owners (
        review_id TEXT PRIMARY KEY REFERENCES reviews(id) ON DELETE CASCADE,
        owner TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS review_owners_by_owner ON review_owners(owner);
      CREATE TABLE IF NOT EXISTS review_inputs (
        review_id TEXT PRIMARY KEY REFERENCES reviews(id) ON DELETE CASCADE,
        input_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS review_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        ts TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reviews_created_at ON reviews(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_reviews_repo_pr ON reviews(repo_slug, pr_number);
      CREATE INDEX IF NOT EXISTS idx_review_events_review_seq ON review_events(review_id, seq);
    `);
  }

  ping(): boolean {
    if (this.closed) return false;
    const row = this.db.prepare("SELECT 1 AS ok").get() as { ok?: number } | undefined;
    return row?.ok === 1;
  }

  createReview(input: CreateReviewRowInput): ReviewRecord {
    const stmt = this.db.prepare(`
      INSERT INTO reviews (
        id, pr_url, repo_owner, repo_name, repo_slug, pr_number,
        pr_title, pr_author, pr_head_sha, pr_base_ref, pr_head_ref,
        additions, deletions, changed_files,
        harness_kind, agent_name, instance_key, model, mode, focus,
        status, usage_json, timing_json, source, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?
      )
    `);
    stmt.run(
      input.id,
      input.pr_url,
      input.repo_owner,
      input.repo_name,
      input.repo_slug,
      input.pr_number,
      input.pr_title,
      input.pr_author,
      input.pr_head_sha,
      input.pr_base_ref,
      input.pr_head_ref,
      input.additions,
      input.deletions,
      input.changed_files,
      input.harness_kind,
      input.agent_name,
      input.instance_key,
      input.model,
      input.mode,
      input.focus,
      input.status,
      JSON.stringify(EMPTY_USAGE),
      JSON.stringify({}),
      input.source,
      input.created_at,
      input.created_at,
    );
    const created = this.getReview(input.id, false);
    if (!created) throw new Error(`Failed to persist review ${input.id}`);
    return created;
  }

  updateReview(id: string, patch: UpdateReviewPatch): ReviewRecord | null {
    const sets: string[] = [];
    const values: Array<string | number | null> = [];

    const push = (col: string, val: string | number | null) => {
      sets.push(`${col} = ?`);
      values.push(val);
    };

    if (patch.input) {
      this.db.prepare("INSERT OR IGNORE INTO review_inputs SELECT id, ? FROM reviews WHERE id = ?")
        .run(JSON.stringify(patch.input), id);
    }
    if (patch.pr_title !== undefined) push("pr_title", patch.pr_title);
    if (patch.pr_author !== undefined) push("pr_author", patch.pr_author);
    if (patch.pr_head_sha !== undefined) push("pr_head_sha", patch.pr_head_sha);
    if (patch.pr_base_ref !== undefined) push("pr_base_ref", patch.pr_base_ref);
    if (patch.pr_head_ref !== undefined) push("pr_head_ref", patch.pr_head_ref);
    if (patch.additions !== undefined) push("additions", patch.additions);
    if (patch.deletions !== undefined) push("deletions", patch.deletions);
    if (patch.changed_files !== undefined) push("changed_files", patch.changed_files);
    if (patch.agent_name !== undefined) push("agent_name", patch.agent_name);
    if (patch.model !== undefined) push("model", patch.model);
    if (patch.status !== undefined) push("status", patch.status);
    if (patch.verdict !== undefined) push("verdict", patch.verdict);
    if (patch.summary !== undefined) push("summary", patch.summary);
    if (patch.findings !== undefined) push("findings_json", JSON.stringify(patch.findings));
    if (patch.patch_diff !== undefined) push("patch_diff", patch.patch_diff);
    if (patch.raw_output !== undefined) push("raw_output", patch.raw_output);
    if (patch.tests_run !== undefined) push("tests_run_json", JSON.stringify(patch.tests_run));
    if (patch.session_id !== undefined) push("session_id", patch.session_id);
    if (patch.trace_id !== undefined) push("trace_id", patch.trace_id);
    if (patch.woke_from !== undefined) push("woke_from", patch.woke_from);
    if (patch.trace !== undefined) push("trace_json", patch.trace ? JSON.stringify(patch.trace) : null);
    if (patch.usage !== undefined) push("usage_json", JSON.stringify(patch.usage));
    if (patch.timing !== undefined) push("timing_json", JSON.stringify(patch.timing));
    if (patch.replay_id !== undefined) push("replay_id", patch.replay_id);
    if (patch.replay_url !== undefined) push("replay_url", patch.replay_url);
    if (patch.replay_embed_html !== undefined) push("replay_embed_html", patch.replay_embed_html);
    if (patch.replay_published_at !== undefined) push("replay_published_at", patch.replay_published_at);
    if (patch.error_message !== undefined) push("error_message", patch.error_message);
    if (patch.error_code !== undefined) push("error_code", patch.error_code);
    if (patch.completed_at !== undefined) push("completed_at", patch.completed_at);

    if (sets.length === 0) return this.getReview(id, false);
    push("updated_at", new Date().toISOString());
    values.push(id);

    this.db.prepare(`UPDATE reviews SET ${sets.join(", ")} WHERE id = ?`).run(...values);
    return this.getReview(id, false);
  }

  appendEvent(reviewId: string, event: Omit<HarnessEventRecord, "seq">): HarnessEventRecord | null {
    const exists = this.db.prepare("SELECT 1 AS ok FROM reviews WHERE id = ?").get(reviewId) as
      | { ok?: number }
      | undefined;
    if (!exists) return null;
    const row = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM review_events WHERE review_id = ?")
      .get(reviewId) as { max_seq?: number } | undefined;
    const seq = (row?.max_seq ?? 0) + 1;
    const fullEvent: HarnessEventRecord = { ...event, seq };
    try {
      this.db
        .prepare("INSERT INTO review_events (review_id, seq, event_type, ts, payload_json) VALUES (?, ?, ?, ?, ?)")
        .run(reviewId, seq, fullEvent.type, fullEvent.ts, JSON.stringify(fullEvent));
      return fullEvent;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("FOREIGN KEY")) {
        return null;
      }
      throw err;
    }
  }

  getEvents(reviewId: string, afterSeq = 0): HarnessEventRecord[] {
    const rows = this.db
      .prepare("SELECT payload_json FROM review_events WHERE review_id = ? AND seq > ? ORDER BY seq ASC")
      .all(reviewId, afterSeq) as Array<{ payload_json: string }>;
    return rows
      .map((row) => safeJsonParse<HarnessEventRecord | null>(row.payload_json, null))
      .filter((item): item is HarnessEventRecord => item !== null);
  }

  getReview(id: string, includeEvents = true): ReviewRecord | null {
    const row = this.db.prepare("SELECT * FROM reviews WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const review = this.hydrate(row);
    // Only detail responses include the snapshot, never the history index.
    const snapshot = this.db.prepare("SELECT input_json FROM review_inputs WHERE review_id = ?").get(id);
    if (snapshot) review.input = safeJsonParse<ReviewInput | undefined>(snapshot.input_json, undefined);
    // Recheck proposals saved before mode and echo validation was introduced.
    review.patch_diff = proposedPatch(review.mode, review.input?.diff, String(row.patch_diff ?? ""));
    if (includeEvents) {
      review.events = this.getEvents(id);
    }
    return review;
  }

  setOwner(id: string, owner: string): void {
    this.db.prepare("INSERT INTO review_owners(review_id,owner) VALUES (?,?)").run(id, owner);
  }

  isOwner(id: string, owner: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM review_owners WHERE review_id = ? AND owner = ?").get(id, owner));
  }

  listReviews(limit = 50, repoFilter?: string, owner?: string): ReviewRecord[] {
    const bounded = Math.max(1, Math.min(200, Math.trunc(limit)));
    if (owner !== undefined) {
      const rows = this.db.prepare(
        `SELECT r.* FROM reviews r JOIN review_owners o ON r.id = o.review_id
         WHERE o.owner = ? AND (? IS NULL OR r.repo_slug = ?) ORDER BY r.created_at DESC LIMIT ?`
      ).all(owner, repoFilter ?? null, repoFilter ?? null, bounded);
      return rows.map(row => this.hydrate(row));
    }
    const rows = repoFilter
      ? (this.db
          .prepare("SELECT * FROM reviews WHERE repo_slug = ? ORDER BY created_at DESC LIMIT ?")
          .all(repoFilter, bounded) as Array<Record<string, unknown>>)
      : (this.db
          .prepare("SELECT * FROM reviews ORDER BY created_at DESC LIMIT ?")
          .all(bounded) as Array<Record<string, unknown>>);
    return rows.map((row) => this.hydrate(row));
  }

  deleteReview(id: string): boolean {
    const res = this.db.prepare("DELETE FROM reviews WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // ignore on in-memory or already-closing database
    }
    this.db.close();
  }

  private hydrate(row: Record<string, unknown>): ReviewRecord {
    const usage = {
      ...EMPTY_USAGE,
      ...safeJsonParse<Partial<ReviewUsage>>(row.usage_json, {}),
    };
    return {
      id: String(row.id),
      pr_url: String(row.pr_url),
      repo_owner: String(row.repo_owner),
      repo_name: String(row.repo_name),
      repo_slug: String(row.repo_slug),
      pr_number: Number(row.pr_number),
      pr_title: String(row.pr_title ?? ""),
      pr_author: String(row.pr_author ?? ""),
      pr_head_sha: String(row.pr_head_sha ?? ""),
      pr_base_ref: String(row.pr_base_ref ?? ""),
      pr_head_ref: String(row.pr_head_ref ?? ""),
      additions: Number(row.additions ?? 0),
      deletions: Number(row.deletions ?? 0),
      changed_files: Number(row.changed_files ?? 0),
      harness_kind: String(row.harness_kind) as HarnessKind,
      agent_name: String(row.agent_name),
      instance_key: String(row.instance_key),
      model: String(row.model),
      mode: String(row.mode) as ReviewMode,
      focus: String(row.focus ?? ""),
      status: String(row.status) as ReviewStatus,
      verdict: (row.verdict ? String(row.verdict) : null) as ReviewVerdict | null,
      summary: String(row.summary ?? ""),
      findings: safeJsonParse<ReviewFinding[]>(row.findings_json, []),
      patch_diff: "", // Only detail responses have the input needed to validate a proposal.
      raw_output: String(row.raw_output ?? ""),
      tests_run: safeJsonParse<string[]>(row.tests_run_json, []),
      session_id: row.session_id ? String(row.session_id) : null,
      trace_id: row.trace_id ? String(row.trace_id) : null,
      woke_from: row.woke_from ? String(row.woke_from) : null,
      trace: safeJsonParse<TurnTrace | null>(row.trace_json, null),
      usage,
      timing: safeJsonParse<ReviewTiming>(row.timing_json, {}),
      replay_id: row.replay_id ? String(row.replay_id) : null,
      replay_url: row.replay_url ? String(row.replay_url) : null,
      replay_embed_html: row.replay_embed_html ? String(row.replay_embed_html) : null,
      replay_published_at: row.replay_published_at ? String(row.replay_published_at) : null,
      error_message: row.error_message ? String(row.error_message) : null,
      error_code: row.error_code ? String(row.error_code) : null,
      source: (String(row.source ?? "ui") as "ui" | "api" | "webhook"),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      completed_at: row.completed_at ? String(row.completed_at) : null,
    };
  }
}
