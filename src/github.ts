import { captureInput } from "./evidence.ts";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PrContext, PrFileSummary } from "./types.ts";

export interface ParsedPrUrl {
  owner: string;
  repo: string;
  number: number;
  slug: string;
  instance_key: string;
  canonical_url: string;
}

export interface GitHubFetchOptions {
  githubApiUrl: string;
  githubToken?: string;
  maxDiffBytes?: number;
  signal?: AbortSignal;
}

export class GitHubError extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint?: string;

  constructor(message: string, status: number, code: string, hint?: string) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

// Reject common credential formats instead of persisting a redacted diff
// whose bytes could no longer be checked against the submitted source.
export function requireShareable(...inputs: string[]): void {
  const credential = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-|xox[baprs]-)[\w-]{16,}|\b(?:api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*["'][^"'\s]{8,}["']|\bBearer\s+[\w.\-]{16,})/i;
  if (inputs.some(value => credential.test(value))) {
    throw new GitHubError("Possible credential detected. Remove credentials before reviewing.", 400, "sensitive_input");
  }
}

export function sanitizeInstanceKey(slug: string): string {
  const normalized = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/, "");
  return normalized || "default";
}

export function parsePrUrl(rawUrl: string): ParsedPrUrl {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new GitHubError(
      "Enter a full GitHub pull request URL such as https://github.com/owner/repo/pull/123.",
      400,
      "invalid_pr_url",
    );
  }

  if (!["https:", "http:"].includes(parsed.protocol)) {
    throw new GitHubError("Pull request URL must use https://github.com.", 400, "invalid_pr_url");
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    throw new GitHubError(
      `Unsupported host "${parsed.hostname}". Provide a github.com pull request URL.`,
      400,
      "unsupported_host",
    );
  }

  const match = parsed.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([0-9]+)(?:\/.*)?$/);
  if (!match) {
    throw new GitHubError(
      "URL must match https://github.com/<owner>/<repo>/pull/<number>.",
      400,
      "invalid_pr_url",
    );
  }

  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, "");
  const number = Number(match[3]);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new GitHubError("Pull request number must be a positive integer.", 400, "invalid_pr_url");
  }

  requireShareable(owner, repo);
  const slug = `${owner}/${repo}`;
  return {
    owner,
    repo,
    number,
    slug,
    instance_key: sanitizeInstanceKey(`${owner}-${repo}`),
    canonical_url: `https://github.com/${owner}/${repo}/pull/${number}`,
  };
}

function buildGitHubHeaders(accept: string, token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "b3-pr-autopilot/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchPullRequest(
  pr: ParsedPrUrl,
  options: GitHubFetchOptions,
): Promise<PrContext> {
  const base = options.githubApiUrl.replace(/\/+$/, "");
  const prEndpoint = `${base}/repos/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/pulls/${pr.number}`;
  const filesEndpoint = `${prEndpoint}/files?per_page=50`;

  let metaRes: Response;
  let diffRes: Response;
  let filesRes: Response | null;
  try {
    [metaRes, diffRes, filesRes] = await Promise.all([
      fetch(prEndpoint, {
        headers: buildGitHubHeaders("application/vnd.github+json", options.githubToken),
        signal: options.signal,
      }),
      fetch(prEndpoint, {
        headers: buildGitHubHeaders("application/vnd.github.v3.diff", options.githubToken),
        signal: options.signal,
      }),
      fetch(filesEndpoint, {
        headers: buildGitHubHeaders("application/vnd.github+json", options.githubToken),
        signal: options.signal,
      }).catch(() => null),
    ]);
  } catch (err) {
    if (options.signal?.aborted) {
      throw new GitHubError("GitHub pull request fetch was canceled.", 499, "github_aborted");
    }
    if (base.includes("api.github.com")) {
      const fallback = await fetchPullRequestFromPatch(pr, options);
      if (fallback) return fallback;
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new GitHubError(
      `Unable to reach GitHub API for ${pr.slug}#${pr.number}: ${msg}`,
      502,
      "github_network_error",
      "Check outbound connectivity to api.github.com and github.com.",
    );
  }

  if (!metaRes.ok) {
    const bodyText = await metaRes.text().catch(() => "");
    if (metaRes.status === 404) {
      throw new GitHubError(
        `Pull request ${pr.slug}#${pr.number} was not found on GitHub.`,
        404,
        "pr_not_found",
        options.githubToken
          ? "Check that the repository, PR number, and token permissions are valid."
          : "Use a public GitHub pull request.",
      );
    }
    if (metaRes.status === 429 || (metaRes.status === 403 && bodyText.toLowerCase().includes("rate limit"))) {
      if (base.includes("api.github.com")) {
        const fallback = await fetchPullRequestFromPatch(pr, options);
        if (fallback) return fallback;
      }
      throw new GitHubError(
        "GitHub API rate limit exceeded while fetching PR metadata.",
        429,
        "github_rate_limited",
        "Set GITHUB_TOKEN to increase the GitHub API rate limit from 60 to 5,000 requests/hour.",
      );
    }
    throw new GitHubError(
      `GitHub API returned HTTP ${metaRes.status} for ${pr.slug}#${pr.number}.`,
      metaRes.status,
      "github_upstream_error",
      "Check the public repository and PR number.",
    );
  }

  const meta = (await metaRes.json()) as {
    title?: string;
    body?: string | null;
    state?: string;
    user?: { login?: string };
    head?: { sha?: string; ref?: string };
    base?: { ref?: string; repo?: { private?: boolean; visibility?: string } };
    additions?: number;
    deletions?: number;
    changed_files?: number;
  };

  const repo = meta.base?.repo;
  if (repo?.private || (repo?.visibility && repo.visibility !== "public") ||
      (options.githubToken && repo?.private !== false)) {
    throw new GitHubError("Only public GitHub pull requests can be saved.", 403, "private_repository");
  }

  let rawDiff = "";
  let patchFallbackCtx: PrContext | null = null;
  if (diffRes.ok) {
    rawDiff = await diffRes.text();
  } else if (diffRes.status === 403 || diffRes.status === 429) {
    const diffErrBody = await diffRes.text().catch(() => "");
    if (base.includes("api.github.com")) {
      patchFallbackCtx = await fetchPullRequestFromPatch(pr, options);
    }
    if (patchFallbackCtx) {
      rawDiff = patchFallbackCtx.diff;
    } else {
      throw new GitHubError(
        `GitHub API rate limit or access restriction while fetching diff for ${pr.slug}#${pr.number} (HTTP ${diffRes.status}).`,
        diffRes.status === 403 && diffErrBody.toLowerCase().includes("rate limit") ? 429 : diffRes.status,
        "github_rate_limited",
        "Set GITHUB_TOKEN to increase the GitHub API rate limit from 60 to 5,000 requests/hour.",
      );
    }
  } else {
    throw new GitHubError(
      `Failed to fetch unified diff for ${pr.slug}#${pr.number} (HTTP ${diffRes.status}).`,
      diffRes.status,
      "github_diff_error",
    );
  }

  const input = patchFallbackCtx?.input ?? captureInput(rawDiff, "github", options.maxDiffBytes);
  if (!input.diff.trim()) throw new GitHubError("GitHub returned an empty diff.", 422, "empty_diff");
  requireShareable(input.diff, meta.title ?? "", meta.body ?? "", meta.head?.ref ?? "", meta.base?.ref ?? "", meta.user?.login ?? "");

  let files: PrFileSummary[] = [];
  if (filesRes && filesRes.ok) {
    const rawFiles = (await filesRes.json()) as Array<{
      filename?: string;
      status?: string;
      additions?: number;
      deletions?: number;
      changes?: number;
    }>;
    if (Array.isArray(rawFiles)) {
      files = rawFiles.map((f) => ({
        filename: String(f.filename ?? ""),
        status: String(f.status ?? "modified"),
        additions: Number(f.additions ?? 0),
        deletions: Number(f.deletions ?? 0),
        changes: Number(f.changes ?? 0),
      }));
    }
  }

  requireShareable(...files.map(file => file.filename));
  return {
    owner: pr.owner,
    repo: pr.repo,
    number: pr.number,
    slug: pr.slug,
    canonical_url: pr.canonical_url,
    title: String(meta.title ?? `PR #${pr.number}`),
    body: String(meta.body ?? "").slice(0, 8000),
    author: String(meta.user?.login ?? "unknown"),
    state: String(meta.state ?? "open"),
    head_sha: String(meta.head?.sha ?? ""),
    head_ref: String(meta.head?.ref ?? ""),
    base_ref: String(meta.base?.ref ?? "main"),
    additions: Number(meta.additions ?? 0),
    deletions: Number(meta.deletions ?? 0),
    changed_files: Number(meta.changed_files ?? files.length),
    files,
    input,
    diff: input.diff,
    diff_truncated: input.truncated,
  };
}

async function fetchPullRequestFromPatch(
  pr: ParsedPrUrl,
  options: GitHubFetchOptions,
): Promise<PrContext | null> {
  const patchUrl = `https://github.com/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/pull/${pr.number}.patch`;
  let res: Response;
  try {
    res = await fetch(patchUrl, {
      headers: { Accept: "text/plain", "User-Agent": "b3-pr-autopilot/1.0" },
      redirect: "follow",
      signal: options.signal,
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const patchText = await res.text();
  if (!patchText.includes("diff --git ")) return null;

  const headShaMatch = [...patchText.matchAll(/^From ([0-9a-f]{40})\b/gm)].at(-1);
  const authorMatch = patchText.match(/^From:\s*([^<\n]+)/m);
  const subjectMatch = patchText.match(/^Subject:\s*(?:\[PATCH[^\]]*\]\s*)?(.+)/m);
  const diffStart = patchText.indexOf("diff --git ");
  const rawDiff = diffStart >= 0 ? patchText.slice(diffStart) : patchText;

  const filesMap = new Map<string, PrFileSummary>();
  let currentFile: PrFileSummary | null = null;
  let totalAdditions = 0;
  let totalDeletions = 0;
  for (const line of rawDiff.split("\n")) {
    const fileMatch = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (fileMatch) {
      const filename = fileMatch[2];
      currentFile = filesMap.get(filename) ?? {
        filename,
        status: "modified",
        additions: 0,
        deletions: 0,
        changes: 0,
      };
      filesMap.set(filename, currentFile);
      continue;
    }
    if (!currentFile) continue;
    if (line.startsWith("new file mode")) currentFile.status = "added";
    else if (line.startsWith("deleted file mode")) currentFile.status = "removed";
    else if (line.startsWith("+") && !line.startsWith("+++")) {
      currentFile.additions += 1;
      currentFile.changes += 1;
      totalAdditions += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      currentFile.deletions += 1;
      currentFile.changes += 1;
      totalDeletions += 1;
    }
  }

  const input = captureInput(rawDiff, "patch", options.maxDiffBytes);
  requireShareable(input.diff, subjectMatch?.[1] ?? "", authorMatch?.[1] ?? "");

  const files = [...filesMap.values()];
  requireShareable(...files.map(file => file.filename));
  return {
    owner: pr.owner,
    repo: pr.repo,
    number: pr.number,
    slug: pr.slug,
    canonical_url: pr.canonical_url,
    title: subjectMatch?.[1]?.trim() || `PR #${pr.number}`,
    body: "",
    author: authorMatch?.[1]?.trim() || "unknown",
    state: "open",
    head_sha: headShaMatch?.[1] || "",
    head_ref: `pr-${pr.number}`,
    base_ref: "main",
    additions: totalAdditions,
    deletions: totalDeletions,
    changed_files: files.length,
    files,
    input,
    diff: input.diff,
    diff_truncated: input.truncated,
  };
}

export function verifyGitHubSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith("sha256=")) return false;

  const providedHex = trimmed.slice("sha256=".length);
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expectedHex = createHmac("sha256", secret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(providedHex.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(providedBuf, expectedBuf);
}

export interface WebhookPrTrigger {
  action: string;
  pr_url: string;
  repo_slug: string;
  pr_number: number;
  pr_title: string;
  draft: boolean;
}

const REVIEWABLE_ACTIONS = new Set(["opened", "synchronize", "reopened", "ready_for_review"]);

export function extractWebhookPr(
  eventName: string | undefined | null,
  payload: unknown,
): { trigger: WebhookPrTrigger | null; ignoredReason?: string } {
  if (eventName === "ping") {
    return { trigger: null, ignoredReason: "ping" };
  }
  if (eventName !== "pull_request") {
    return { trigger: null, ignoredReason: `unsupported_event:${eventName ?? "unknown"}` };
  }
  if (!payload || typeof payload !== "object") {
    return { trigger: null, ignoredReason: "invalid_payload" };
  }
  const obj = payload as Record<string, unknown>;
  const action = typeof obj.action === "string" ? obj.action : "";
  if (!REVIEWABLE_ACTIONS.has(action)) {
    return { trigger: null, ignoredReason: `ignored_action:${action || "none"}` };
  }
  const pr = obj.pull_request as Record<string, unknown> | undefined;
  const repo = obj.repository as Record<string, unknown> | undefined;
  if (repo?.private === true || repo?.visibility === "internal") return { trigger: null, ignoredReason: "private_repository" };
  const htmlUrl = typeof pr?.html_url === "string" ? pr.html_url : "";
  const fullName = typeof repo?.full_name === "string" ? repo.full_name : "";
  const prNumber = Number(pr?.number ?? obj.number ?? 0);
  const prTitle = typeof pr?.title === "string" ? pr.title : `PR #${prNumber}`;
  const draft = Boolean(pr?.draft);

  if (draft) {
    return { trigger: null, ignoredReason: "draft_pr" };
  }

  const prUrl = htmlUrl || (fullName && prNumber > 0 ? `https://github.com/${fullName}/pull/${prNumber}` : "");
  if (!prUrl) {
    return { trigger: null, ignoredReason: "missing_pr_url" };
  }

  return {
    trigger: {
      action,
      pr_url: prUrl,
      repo_slug: fullName,
      pr_number: prNumber,
      pr_title: prTitle,
      draft,
    },
  };
}
