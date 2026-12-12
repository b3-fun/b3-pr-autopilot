export type HarnessKind = "opencode" | "codex" | "pi" | "claude-code";

export type ReviewMode = "review" | "fix";

export type ReviewStatus = "queued" | "running" | "completed" | "failed" | "canceled";

export type FindingSeverity = "critical" | "warning" | "nit";

export type ReviewVerdict = "approve" | "comment" | "request_changes";

export interface ReviewInput {
  source: "github" | "patch" | "sample" | "paste";
  diff: string;
  bytes: number;
  total_bytes: number;
  sha256: string;
  truncated: boolean;
}

export interface ReviewFinding {
  input_row?: number | null;
  severity: FindingSeverity;
  title: string;
  file: string;
  line: number | null;
  explanation: string;
  suggestion: string;
}

export interface ReviewUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  reasoning_tokens: number;
  cost_usd: number;
  model_calls: number;
  tool_calls: number;
}

export interface ReviewTiming {
  queue_ms?: number;
  wake_ms?: number;
  deliver_ms?: number;
  harness_ms?: number;
  model_ms?: number;
  tool_ms?: number;
  wall_ms?: number;
}

// Safe to persist with the browser-scoped review. No endpoint, agent name,
// request ID, credential, provider message or request metadata.
export interface HarnessIssue {
  operation: "List harnesses" | "List agents" | "Look up agent" | "Create agent" | "Update agent" | "Send turn" | "Read events";
  status: 403 | 404;
  code: string;
  reason?: "scope" | "scope_escalation";
  explanation: string;
}

export interface HarnessEventRecord {
  harness_issue?: HarnessIssue;
  seq: number;
  type: string;
  ts: string;
  summary: string;
  tool_name?: string;
  tool_input?: string;
  tool_output?: string;
  tool_status?: string;
  model?: string;
  duration_ms?: number;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
  text?: string;
  woke_from?: string;
  raw?: Record<string, unknown>;
}

export interface TurnTraceSpan {
  span_id: string;
  parent_span_id: string | null;
  kind: string;
  name: string;
  source: string;
  started_at: string;
  duration_ms: number;
  status: string;
  model?: string;
  ttft_ms?: number;
  cost_usd?: number;
  tokens?: {
    input?: number;
    output?: number;
    cache_read?: number;
    reasoning?: number;
  };
}

export interface TurnTrace {
  object: string;
  session_id: string;
  agent_id?: string;
  instance_id?: string;
  key?: string;
  trace_id: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  duration_ms: number;
  totals: {
    model_calls: number;
    tool_calls: number;
    errors: number;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens?: number;
    cache_write_tokens?: number;
    reasoning_tokens?: number;
    cost_usd: number;
  };
  spans: TurnTraceSpan[];
}

export interface ReplayRecord {
  id: string;
  session_id: string;
  url: string;
  embed_html: string;
  oembed_url?: string;
  title: string;
  share?: string;
  created_at: string;
  expires_at?: string | null;
}

export interface PrFileSummary {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
}

export interface PrContext {
  owner: string;
  repo: string;
  number: number;
  slug: string;
  canonical_url: string;
  title: string;
  body: string;
  author: string;
  state: string;
  head_sha: string;
  head_ref: string;
  base_ref: string;
  additions: number;
  deletions: number;
  changed_files: number;
  files: PrFileSummary[];
  diff: string;
  diff_truncated: boolean;
  input: ReviewInput;
}

export interface ReviewRecord {
  input?: ReviewInput;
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
  verdict: ReviewVerdict | null;
  summary: string;
  findings: ReviewFinding[];
  patch_diff: string;
  raw_output: string;
  tests_run: string[];
  session_id: string | null;
  trace_id: string | null;
  woke_from: string | null;
  trace: TurnTrace | null;
  usage: ReviewUsage;
  timing: ReviewTiming;
  replay_id: string | null;
  replay_url: string | null;
  replay_embed_html: string | null;
  replay_published_at: string | null;
  error_message: string | null;
  error_code: string | null;
  source: "ui" | "api" | "webhook";
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  events?: HarnessEventRecord[];
}

export interface HarnessCatalogEntry {
  kind: HarnessKind;
  name: string;
  driver: string;
  available: boolean;
  default_version: string;
  versions: string[];
  modes: string[];
  auth_node: boolean;
  auth_key: boolean;
  agent_name: string;
  agent_provisioned: boolean;
  agent_revision: number | null;
  instances: number;
}

export interface ParsedReviewOutput {
  verdict: ReviewVerdict;
  summary: string;
  findings: ReviewFinding[];
  patch_diff: string;
  tests_run: string[];
}
