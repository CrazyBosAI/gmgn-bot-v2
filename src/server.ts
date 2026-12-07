import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { resolve, extname, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config/load.js";
import { MockGmgnClient } from "./client/mock-client.js";
import { getStrategy } from "./strategy/registry.js";
import { BotEngine } from "./bot/engine.js";
import { Logger } from "./utils/logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Prefer sibling public/ (dev via tsx) or dist/public (compiled start)
const PUBLIC_DIR = existsSync(resolve(__dirname, "../public"))
  ? resolve(__dirname, "../public")
  : resolve(__dirname, "public");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

function forcePaperConfig() {
  const config = loadConfig();
  config.mode = "paper";
  config.trading.enableRealTrading = false;
  config.trading.walletAddress = "";
  // Livelier dashboard without hammering anything real
  if (config.pollIntervalMs > 15_000) config.pollIntervalMs = 12_000;
  return config;
}

async function main(): Promise<void> {
  // Never honor live-trading env in the dashboard process
  delete process.env.GMGN_ENABLE_REAL_TRADING;
  delete process.env.GMGN_API_KEY;
  delete process.env.GMGN_PRIVATE_KEY;

  const config = forcePaperConfig();
  const logger = new Logger(config.logging.level);
  const client = new MockGmgnClient(undefined, {
    simulatedSlippagePct: config.paper.simulatedSlippagePct,
    priceNoisePct: config.paper.priceNoisePct,
  });
  const strategy = getStrategy(config.strategy);
  const engine = new BotEngine(config, client, strategy, logger);

  engine.start();

  const port = Number(process.env.PORT || process.env.WEB_PORT || 3847);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);

      if (url.pathname === "/api/status" || url.pathname === "/api/health") {
        const state = await engine.getDashboardState();
        state.simulationLabel = "paper simulation";
        state.simulationNote =
          "Local live paper loop — mock market only, no API keys.";
        const body = JSON.stringify(state);
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(body);
        return;
      }

      if (url.pathname === "/api/ping") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, mode: "paper" }));
        return;
      }

      // Read-only: reject any mutating method on API
      if (url.pathname.startsWith("/api/") && req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "read-only dashboard" }));
        return;
      }

      let path = url.pathname === "/" ? "/index.html" : url.pathname;
      // Prevent path traversal
      path = path.replace(/\.\./g, "");
      const filePath = join(PUBLIC_DIR, path);
      if (!filePath.startsWith(PUBLIC_DIR) || !existsSync(filePath)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      const ext = extname(filePath);
      const data = readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=60",
      });
      res.end(data);
    } catch (e) {
      logger.error("http error", { err: (e as Error).message });
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "internal error" }));
    }
  });

  server.listen(port, "0.0.0.0", () => {
    logger.info("dashboard listening", {
      port,
      mode: "paper",
      publicDir: PUBLIC_DIR,
    });
  });

  const shutdown = () => {
    engine.stop();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(JSON.stringify({ level: "error", msg: String(err?.message ?? err) }));
  process.exit(1);
});
