import { createHash } from "node:crypto";
import type { ParsedReviewOutput, ReviewFinding, ReviewInput, ReviewMode } from "./types.ts";

export const MAX_DIFF_BYTES = 140_000;

// Keep the input verbatim. Truncation notices belong outside the source.
export function captureInput(raw: string, source: ReviewInput["source"], limit = MAX_DIFF_BYTES): ReviewInput {
  const bytes = Buffer.from(raw, "utf8");
  let end = Math.min(bytes.length, limit);
  if (end < bytes.length) {
    while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
    const lastCompleteLine = bytes.subarray(0, end).lastIndexOf(10);
    if (lastCompleteLine >= 0) end = lastCompleteLine + 1;
  }
  const prefix = bytes.subarray(0, end);
  return {
    source, diff: prefix.toString("utf8"), bytes: end, total_bytes: bytes.length,
    sha256: createHash("sha256").update(prefix).digest("hex"),
    truncated: end < bytes.length,
  };
}

// Match only a unique file + resulting line inside a real input hunk.
// Missing files, deleted lines, duplicate patch-series locations and omitted
// ranges stay unlinked. Never accept a location supplied as model metadata.
export function linkFindings(input: ReviewInput, findings: ReviewFinding[]): ReviewFinding[] {
  const wanted = new Map<string, number | null>();
  for (const f of findings) if (f.line) wanted.set(f.file.replace(/^\.\//, "") + ":" + f.line, null);
  let path = "", line = 0, remaining = 0, oldRemaining = 0;
  const rows = input.diff.split("\n");
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i].replace(/\r$/, "");
    if (row.startsWith("diff --git ")) {
      path = "";
      remaining = oldRemaining = 0;
    } else if (!remaining && !oldRemaining && row.startsWith("+++ ") && rows[i - 1]?.startsWith("--- ")) {
      path = row.slice(4).split("\t")[0].replace(/^b\//, "");
      if (path === "/dev/null") path = "";
      remaining = oldRemaining = 0;
    } else if (row.startsWith("@@ ")) {
      const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
      remaining = hunk ? Number(hunk[3] ?? 1) : 0;
      oldRemaining = hunk ? Number(hunk[1] ?? 1) : 0;
      line = hunk ? Number(hunk[2]) : 0;
    } else if (path && (remaining || oldRemaining) && !row.startsWith("\\")) {
      if (row[0] !== "+") oldRemaining--;
      if (row[0] !== "-") remaining--;
      if (!/^[+ -]/.test(row) || oldRemaining < 0 || remaining < 0) {
        remaining = oldRemaining = 0;
        continue;
      }
      if (row[0] === "-") continue;
      const key = path + ":" + line++;
      if (wanted.has(key)) wanted.set(key, wanted.get(key) === null ? i + 1 : -1);
    }
  }
  return findings.map(f => {
    const row = wanted.get(f.file.replace(/^\.\//, "") + ":" + f.line);
    return { ...f, input_row: row && row > 0 ? row : null };
  });
}

// Compare signed edits, ignoring Git metadata, context, hunk offsets and whitespace.
// Models sometimes return only a subset of the reviewed diff with fresh headers.
export function proposedPatch(mode: ReviewMode, input: string | undefined, candidate: string): string {
  if (mode !== "fix" || !input?.trim() || !candidate.trim()) return "";
  const patch = candidate.trim().replace(/\r\n/g, "\n").replace(/^```(?:diff|patch)?[ \t]*\n([\s\S]*)\n```$/i, "$1");
  const normalize = (line: string) => line.replace(/\s+/g, "");
  const original = new Set(input.split("\n").filter(row => /^[+-]/.test(row)).map(normalize));
  const rows = patch.split("\n");
  const added: string[] = [], removed: string[] = [];
  let file = false, hunk = false, novel = false;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.startsWith("diff --git ")) {
      file = hunk = false;
    } else if (/^--- \S/.test(row) && /^\+\+\+ \S/.test(rows[i + 1] ?? "")) {
      file = true;
      hunk = false;
      i++;
    } else if (row.startsWith("@@")) {
      hunk = file && /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(row);
      if (!hunk) return "";
    } else if (hunk && /^[+-]/.test(row)) {
      const edit = normalize(row);
      if (edit.length === 1) continue;
      if (!original.has(edit)) novel = true;
      (row[0] === "+" ? added : removed).push(edit.slice(1));
    }
  }
  return novel && added.join("\n") !== removed.join("\n") ? patch : "";
}

export function groundReview(input: ReviewInput, parsed: ParsedReviewOutput, mode: ReviewMode = "review"): ParsedReviewOutput {
  return {
    ...parsed,
    findings: linkFindings(input, parsed.findings),
    verdict: input.truncated && parsed.verdict === "approve" ? "comment" : parsed.verdict,
    patch_diff: proposedPatch(mode, input.diff, parsed.patch_diff),
  };
}
