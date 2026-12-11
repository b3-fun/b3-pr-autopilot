import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { ReviewStore } from "./db.ts";
import { ReviewOrchestrator } from "./orchestrator.ts";

const config = loadConfig();
const store = new ReviewStore(config.dbPath);
const orchestrator = new ReviewOrchestrator(config, store);
const app = createApp(config, store, orchestrator);

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: config.host,
  },
  (info) => {
    const modeLabel = config.demoMode ? "DEMO" : "LIVE";
    console.log(
      `[b3-pr-autopilot] listening on http://${info.address}:${info.port} (mode=${modeLabel}, b3iq=${config.b3iqApiUrl}, harness=${config.defaultHarness}, db=${config.dbPath})`,
    );
  },
);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[b3-pr-autopilot] received ${signal}, draining...`);

  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    setTimeout(resolve, 5000).unref();
  });

  try {
    await orchestrator.shutdown();
  } finally {
    store.close();
  }

  console.log("[b3-pr-autopilot] shutdown complete.");
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
