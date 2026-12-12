import { proposedPatch } from "./evidence.ts";
import type {
  FindingSeverity,
  ParsedReviewOutput,
  ReviewFinding,
  ReviewRecord,
  ReviewVerdict,
} from "./types.ts";

function normalizeSeverity(raw: unknown): FindingSeverity {
  const s = String(raw ?? "").toLowerCase().trim();
  if (s === "critical" || s === "high" || s === "error" || s === "blocker" || s === "p0" || s === "p1") {
    return "critical";
  }
  if (s === "warning" || s === "medium" || s === "warn" || s === "moderate" || s === "p2") {
    return "warning";
  }
  return "nit";
}

function normalizeVerdict(raw: unknown, findings: ReviewFinding[]): ReviewVerdict {
  const v = String(raw ?? "").toLowerCase().trim();
  if (v === "approve" || v === "approved") return "approve";
  if (v === "request_changes" || v === "changes_requested" || v === "reject") return "request_changes";
  if (v === "comment") return "comment";
  if (findings.some((f) => f.severity === "critical")) return "request_changes";
  if (findings.length > 0) return "comment";
  return "comment";
}

function extractFencedJsonBlocks(text: string): string[] {
  const blocks: string[] = [];
  const regex = /```(?:json|JSON)?\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const candidate = match[1].trim();
    if (candidate.startsWith("{") && candidate.endsWith("}")) {
      blocks.push(candidate);
    }
  }
  return blocks;
}

export function extractTrailingJsonObject(text: string): string | null {
  const lastBrace = text.lastIndexOf("}");
  if (lastBrace === -1) return null;
  let depth = 0;
  let inString = false;
  for (let i = lastBrace; i >= 0; i--) {
    const ch = text[i];
    if (ch === '"') {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && text[j] === "\\"; j--) {
        backslashes++;
      }
      if (backslashes % 2 === 0) {
        inString = !inString;
      }
      continue;
    }
    if (inString) continue;
    if (ch === "}") depth++;
    else if (ch === "{") {
      depth--;
      if (depth === 0) {
        return text.slice(i, lastBrace + 1);
      }
    }
  }
  return null;
}

function extractUnifiedDiffBlock(text: string): string {
  const diffFence = text.match(/```diff\s*\n([\s\S]*?)```/i);
  if (diffFence) return diffFence[1].trim();
  const gitDiffStart = text.indexOf("diff --git ");
  if (gitDiffStart !== -1) {
    return text.slice(gitDiffStart).replace(/```[\s\S]*$/, "").trim();
  }
  return "";
}

function coerceFindings(raw: unknown): ReviewFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: ReviewFinding[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const title = String(rec.title ?? rec.message ?? "").trim();
    const explanation = String(rec.explanation ?? rec.details ?? rec.description ?? "").trim();
    if (!title && !explanation) continue;
    const lineNum = Number.isSafeInteger(Number(rec.line)) && Number(rec.line) > 0 && typeof rec.line !== "boolean"
      ? Number(rec.line)
      : null;
    out.push({
      severity: normalizeSeverity(rec.severity),
      title: title || explanation.slice(0, 96),
      file: String(rec.file ?? rec.path ?? "unknown").trim() || "unknown",
      line: lineNum,
      explanation: explanation || title,
      suggestion: String(rec.suggestion ?? rec.fix ?? "").trim(),
    });
  }
  const order: Record<FindingSeverity, number> = { critical: 0, warning: 1, nit: 2 };
  out.sort((a, b) => order[a.severity] - order[b.severity]);
  return out;
}

export function parseReviewOutput(rawText: string): ParsedReviewOutput {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      verdict: "comment",
      summary: "The harness completed without returning text output.",
      findings: [],
      patch_diff: "",
      tests_run: [],
    };
  }

  const candidates = [...extractFencedJsonBlocks(trimmed).reverse()];
  const trailing = extractTrailingJsonObject(trimmed);
  if (trailing && !candidates.includes(trailing)) {
    candidates.push(trailing);
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    candidates.unshift(trimmed);
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && ("findings" in parsed || "summary" in parsed || "verdict" in parsed)) {
        const findings = coerceFindings(parsed.findings);
        const verdict = normalizeVerdict(parsed.verdict, findings);
        const summary =
          typeof parsed.summary === "string" && parsed.summary.trim()
            ? parsed.summary.trim()
            : `Found ${findings.length} issue${findings.length === 1 ? "" : "s"}.`;
        const patchRaw = typeof parsed.patch === "string"
          ? parsed.patch
          : typeof parsed.patch_diff === "string"
            ? parsed.patch_diff
            : "";
        const patchDiff = patchRaw.trim() || (parsed.patch == null && parsed.patch_diff == null
          ? extractUnifiedDiffBlock(trimmed) : "");
        const testsRun = Array.isArray(parsed.tests_run)
          ? parsed.tests_run.map((t) => String(t).trim()).filter(Boolean)
          : [];
        return {
          verdict,
          summary,
          findings,
          patch_diff: patchDiff,
          tests_run: testsRun,
        };
      }
    } catch {
      // try next candidate
    }
  }

  // Graceful fallback for prose-only harness output
  const patchDiff = extractUnifiedDiffBlock(trimmed);
  const summaryLines = trimmed
    .replace(/```[\s\S]*?```/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const summary = summaryLines.slice(0, 3).join(" ").slice(0, 600) || "Review completed.";

  return {
    verdict: "comment",
    summary,
    findings: [],
    patch_diff: patchDiff,
    tests_run: [],
  };
}

export function formatReviewMarkdown(review: ReviewRecord): string {
  const lines: string[] = [];
  lines.push(`# PR Autopilot Review: ${review.repo_slug}#${review.pr_number}`);
  lines.push("");
  const source = review.input;
  if (source?.source === "sample") lines.push("Offline example. No GitHub request or test execution.");
  else lines.push(`- **PR**: [${review.pr_title || `#${review.pr_number}`}](${review.pr_url})`);
  if (review.pr_head_sha) lines.push(`- GitHub head · \`${review.pr_head_sha}\``);
  if (source) {
    lines.push(`- ${source.truncated ? "Partial input" : "Input"} · ${source.bytes} of ${source.total_bytes} bytes (${source.source})`);
    lines.push(`- SHA-256 · \`${source.sha256}\``);
  } else lines.push("- Input unavailable. Locations unverified.");
  lines.push(`- **Harness**: \`${review.harness_kind}\` (\`${review.agent_name}\`, instance \`${review.instance_key}\`)`);
  lines.push(`- **Model**: \`${review.model}\``);
  lines.push(`- **Mode**: \`${review.mode}\``);
  lines.push(`- **Verdict**: \`${review.verdict ?? review.status}\``);
  if (review.session_id) lines.push(`- **B3IQ Session**: \`${review.session_id}\``);
  if (review.replay_url) lines.push(`- **Turn Replay**: ${review.replay_url}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(review.summary || "_No summary recorded._");
  lines.push("");

  lines.push(`## Findings (${review.findings.length})`);
  lines.push("");
  if (review.findings.length === 0) {
    lines.push("No findings reported.");
  } else {
    for (const f of review.findings) {
      const loc = f.line ? `${f.file}:${f.line}` : f.file;
      lines.push(`### [${f.severity.toUpperCase()}] ${f.title}`);
      const location = f.input_row ? `Input row ${f.input_row}` : "Location unverified";
      lines.push(`\`${loc}\` · ${location}`);
      lines.push("");
      lines.push(f.explanation);
      if (f.suggestion) {
        lines.push("");
        lines.push(`**Suggested fix:** ${f.suggestion}`);
      }
      lines.push("");
    }
  }

  const proposal = proposedPatch(review.mode, review.input?.diff, review.patch_diff);
  if (proposal) {
    lines.push("## Proposed Patch");
    lines.push("");
    lines.push("```diff");
    lines.push(proposal);
    lines.push("```");
    lines.push("");
  }

  if (review.tests_run.length > 0) {
    lines.push("## Model-reported checks (unverified)");
    lines.push("");
    for (const cmd of review.tests_run) {
      lines.push(`- \`${cmd}\``);
    }
    lines.push("");
  }

  return lines.join("\n");
}
