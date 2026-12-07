import type { BotConfig } from "../config/load.js";
import { hasApiKey, isRealTradingAllowed } from "../config/load.js";
import type { Logger } from "../utils/logger.js";
import type { GmgnClient } from "./gmgn-client.js";
import { MockGmgnClient } from "./mock-client.js";
import { RealGmgnClient } from "./real-client.js";

export type { GmgnClient } from "./gmgn-client.js";
export { MockGmgnClient } from "./mock-client.js";
export { RealGmgnClient } from "./real-client.js";

export function createClient(config: BotConfig, logger: Logger): GmgnClient {
  if (config.mode === "paper" || !hasApiKey()) {
    if (config.mode === "live" && !hasApiKey()) {
      logger.warn("No GMGN_API_KEY — falling back to mock client (paper fills only)");
    }
    return new MockGmgnClient(undefined, {
      simulatedSlippagePct: config.paper.simulatedSlippagePct,
      priceNoisePct: config.paper.priceNoisePct,
    });
  }

  const allowRealSwaps = isRealTradingAllowed(config);
  if (!allowRealSwaps) {
    logger.info(
      "API key present but real trading OFF — RealGmgnClient will refuse swaps until dual enable flags are set",
    );
  }
  return new RealGmgnClient({ logger, allowRealSwaps });
}
