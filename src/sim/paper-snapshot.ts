import { cloneDefaultConfig } from "../config/defaults.js";
import { MockGmgnClient } from "../client/mock-client.js";
import { getStrategy } from "../strategy/registry.js";
import { BotEngine, type DashboardState } from "../bot/engine.js";
import { Logger } from "../utils/logger.js";
import { mulberry32, hashString } from "./rng.js";

export type PaperSnapshot = DashboardState & {
  simulationLabel: "paper simulation";
  simulationTick: number;
  simulationNote: string;
};

/**
 * Stateless paper simulation for serverless hosts.
 * Advances from a fixed epoch using the current time so each request
 * yields a deterministic snapshot (no background loop, no disk I/O).
 */
export async function buildPaperSnapshot(nowMs: number = Date.now()): Promise<PaperSnapshot> {
  const config = cloneDefaultConfig();
  config.mode = "paper";
  config.trading.enableRealTrading = false;
  config.trading.walletAddress = "";

  const poll = config.pollIntervalMs;
  const tick = Math.max(0, Math.floor(nowMs / poll));
  // Replay a bounded window so cold starts stay cheap but UI still moves.
  const cycles = Math.min(12, (tick % 12) + 1);
  const startTick = Math.max(0, tick - cycles + 1);

  let tSec = Math.floor((startTick * poll) / 1000) + 1_700_000_000;
  const client = new MockGmgnClient(undefined, {
    simulatedSlippagePct: config.paper.simulatedSlippagePct,
    priceNoisePct: config.paper.priceNoisePct,
    nowSec: () => tSec,
  });

  const logger = new Logger("info");
  const strategy = getStrategy(config.strategy);
  const engine = new BotEngine(config, client, strategy, logger);

  for (let i = 0; i < cycles; i++) {
    const cycleTick = startTick + i;
    const rng = mulberry32(hashString(`paper-${cycleTick}`));
    await engine.runOnce({ rng, nowMs: tSec * 1000 });
    tSec += Math.floor(poll / 1000);
  }

  const state = await engine.getDashboardState();
  state.status = "running";
  state.startedAt = new Date(startTick * poll).toISOString();
  state.lastScanAt = new Date(nowMs).toISOString();

  return {
    ...state,
    simulationLabel: "paper simulation",
    simulationTick: tick,
    simulationNote:
      "Serverless snapshot — mock market only, no live loop, no API keys.",
  };
}
