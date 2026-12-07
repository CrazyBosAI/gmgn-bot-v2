import { loadConfig, isRealTradingAllowed, hasApiKey } from "./config/load.js";
import { createClient } from "./client/index.js";
import { getStrategy, listStrategies } from "./strategy/registry.js";
import { BotEngine } from "./bot/engine.js";
import { Logger } from "./utils/logger.js";

function parseArgs(argv: string[]): { mode?: "paper" | "live"; once?: boolean; config?: string } {
  const out: { mode?: "paper" | "live"; once?: boolean; config?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode" && argv[i + 1]) {
      out.mode = argv[++i] as "paper" | "live";
    } else if (a === "--once") {
      out.once = true;
    } else if (a === "--config" && argv[i + 1]) {
      out.config = argv[++i];
    } else if (a === "--help" || a === "-h") {
      console.log(`Usage: gmgn-bot [--mode paper|live] [--once] [--config path]

Strategies: ${listStrategies().join(", ")}
Real trading requires: config.trading.enableRealTrading=true AND
  GMGN_ENABLE_REAL_TRADING=true AND GMGN_API_KEY AND mode=live.
Default is paper mode with the mock client — no real trades.`);
      process.exit(0);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const config = loadConfig(args.config);
  if (args.mode) config.mode = args.mode;

  const logger = new Logger(config.logging.level, config.logging.file || undefined);

  logger.info("boot", {
    mode: config.mode,
    strategy: config.strategy,
    chain: config.chain,
    hasApiKey: hasApiKey(),
    realTradingAllowed: isRealTradingAllowed(config),
    enableRealTradingConfig: config.trading.enableRealTrading,
  });

  if (config.mode === "live" && !isRealTradingAllowed(config)) {
    logger.warn(
      "Live mode requested but real trading gates not satisfied — client may still do read-only calls if API key is set; swaps remain blocked",
    );
  }

  const client = createClient(config, logger);
  const strategy = getStrategy(config.strategy);
  const engine = new BotEngine(config, client, strategy, logger);

  const shutdown = () => {
    engine.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  if (args.once ?? true) {
    // Default to a single loop for safe demos; pass nothing special for continuous via --watch
    const watch = process.argv.includes("--watch");
    if (watch) {
      engine.start();
    } else {
      await engine.runOnce();
      const snap = engine.portfolio.snapshot();
      logger.info("run complete", {
        cashUsd: snap.cashUsd,
        open: snap.open.length,
        closed: snap.closed.length,
        risk: engine.risk.getState(),
      });
    }
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ level: "error", msg: String(err?.message ?? err) }));
  process.exit(1);
});
