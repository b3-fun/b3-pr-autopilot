import path from "node:path";
import type { HarnessKind } from "./types.ts";

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  b3iqApiUrl: string;
  b3iqApiKey: string;
  defaultHarness: HarnessKind;
  defaultAgentName: string;
  defaultModel: string;
  providerConnection: string;
  providerName: string;
  providerModel: string;
  githubApiUrl: string;
  githubToken: string;
  githubWebhookSecret: string;
  demoMode: boolean;
  publicDir: string;
}

const VALID_HARNESSES = new Set<HarnessKind>(["opencode", "codex", "pi", "claude-code"]);

export function normalizeHarnessKind(raw: unknown, fallback: HarnessKind = "opencode"): HarnessKind {
  if (typeof raw === "string" && VALID_HARNESSES.has(raw as HarnessKind)) {
    return raw as HarnessKind;
  }
  return fallback;
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  argv: string[] = process.argv.slice(2),
): AppConfig {
  const portRaw = Number(env.PORT ?? "8000");
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? Math.trunc(portRaw) : 8000;
  const host = env.HOST?.trim() || "0.0.0.0";
  const dataDir = path.resolve(env.DATA_DIR?.trim() || "./data");
  const dbPath = path.join(dataDir, "pr-autopilot.db");
  const b3iqApiUrl = (
    env.B3IQ_API_URL?.trim() ||
    env.B3OS_API_URL?.trim() ||
    "http://127.0.0.1:7700"
  ).replace(/\/+$/, "");
  const b3iqApiKey = env.B3IQ_API_KEY?.trim() || env.B3OS_API_KEY?.trim() || "";
  const defaultHarness = normalizeHarnessKind(env.DEFAULT_HARNESS?.trim(), "opencode");
  const defaultAgentName = env.DEFAULT_AGENT_NAME?.trim() || "pr-autopilot-reviewer";
  const defaultModel =
    env.DEFAULT_MODEL?.trim() ||
    env.B3IQ_MODEL?.trim() ||
    env.B3OS_MODEL?.trim() ||
    "b3os/default";
  const providerConnection = env.B3IQ_PROVIDER_CONNECTION?.trim() || "";
  const providerName = env.B3IQ_PROVIDER_NAME?.trim() || "openrouter";
  const providerModel = env.B3IQ_PROVIDER_MODEL?.trim() || "";
  const githubApiUrl = (env.GITHUB_API_URL?.trim() || "https://api.github.com").replace(/\/+$/, "");
  const githubToken = env.GITHUB_TOKEN?.trim() || "";
  const githubWebhookSecret = env.GITHUB_WEBHOOK_SECRET?.trim() || "";
  const demoMode =
    env.DEMO_MODE === "1" ||
    env.DEMO_MODE?.toLowerCase() === "true" ||
    argv.includes("--demo");
  const publicDir = path.resolve(import.meta.dirname, "..", "public");

  return {
    port,
    host,
    dataDir,
    dbPath,
    b3iqApiUrl,
    b3iqApiKey,
    defaultHarness,
    defaultAgentName,
    defaultModel,
    providerConnection,
    providerName,
    providerModel,
    githubApiUrl,
    githubToken,
    githubWebhookSecret,
    demoMode,
    publicDir,
  };
}
