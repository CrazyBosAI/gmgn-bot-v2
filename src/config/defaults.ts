import type { BotConfig } from "./load.js";

/** Inlined defaults — no disk read required on serverless hosts. */
export const DEFAULT_CONFIG: BotConfig = {
  chain: "sol",
  mode: "paper",
  strategy: "smart-money-copy",
  pollIntervalMs: 12_000,
  trading: {
    enableRealTrading: false,
    walletAddress: "",
    quoteToken: "So11111111111111111111111111111111111111112",
    quoteDecimals: 9,
    antiMev: true,
  },
  risk: {
    maxPositionUsd: 25,
    positionSizePct: 0.02,
    maxOpenPositions: 3,
    takeProfitPct: 0.35,
    stopLossPct: 0.18,
    maxDailyLossUsd: 50,
    maxSlippagePct: 8,
    killSwitch: false,
    minLiquidityUsd: 50_000,
    minContractScore: 70,
    minDevConductScore: 55,
    maxTop10HolderRate: 0.3,
    maxRugRatio: 0.15,
  },
  strategyParams: {
    smartMoneyCopy: {
      minSmartMoneyBuys: 2,
      clusterWindowSec: 1800,
      minTradeUsd: 100,
      preferSmartOverKol: true,
      signalSources: ["smartmoney", "kol"],
      trackLimit: 50,
    },
  },
  paper: {
    startingBalanceUsd: 1000,
    simulatedSlippagePct: 1.5,
    priceNoisePct: 0.5,
  },
  logging: {
    level: "info",
    file: "",
  },
};

export function cloneDefaultConfig(): BotConfig {
  return structuredClone(DEFAULT_CONFIG);
}
