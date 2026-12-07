import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Chain } from "../types/index.js";
import { cloneDefaultConfig } from "./defaults.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface RiskConfig {
  maxPositionUsd: number;
  positionSizePct: number;
  maxOpenPositions: number;
  takeProfitPct: number;
  stopLossPct: number;
  maxDailyLossUsd: number;
  maxSlippagePct: number;
  killSwitch: boolean;
  minLiquidityUsd: number;
  minContractScore: number;
  minDevConductScore: number;
  maxTop10HolderRate: number;
  maxRugRatio: number;
}

export interface TradingConfig {
  enableRealTrading: boolean;
  walletAddress: string;
  quoteToken: string;
  quoteDecimals: number;
  antiMev: boolean;
}

export interface SmartMoneyCopyParams {
  minSmartMoneyBuys: number;
  clusterWindowSec: number;
  minTradeUsd: number;
  preferSmartOverKol: boolean;
  signalSources: Array<"smartmoney" | "kol">;
  trackLimit: number;
}

export interface BotConfig {
  chain: Chain;
  mode: "paper" | "live";
  strategy: string;
  pollIntervalMs: number;
  trading: TradingConfig;
  risk: RiskConfig;
  strategyParams: {
    smartMoneyCopy: SmartMoneyCopyParams;
  };
  paper: {
    startingBalanceUsd: number;
    simulatedSlippagePct: number;
    priceNoisePct: number;
  };
  logging: {
    level: "debug" | "info" | "warn" | "error";
    file: string;
  };
}

function deepMerge<T extends Record<string, unknown>>(base: T, over: Partial<T>): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof base[k] === "object") {
      out[k] = deepMerge(base[k] as Record<string, unknown>, v as Record<string, unknown>);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export function loadConfig(configPath?: string): BotConfig {
  const defaultPath = resolve(__dirname, "../../config/default.json");
  const path = configPath ? resolve(configPath) : defaultPath;
  let raw: BotConfig;
  if (existsSync(path)) {
    raw = JSON.parse(readFileSync(path, "utf8")) as BotConfig;
  } else if (configPath) {
    throw new Error(`Config not found: ${path}`);
  } else {
    // Serverless / bundled: no disk — use inlined defaults
    raw = cloneDefaultConfig();
  }

  // Env overrides (never persist secrets into config objects that get logged)
  if (process.env.GMGN_WALLET_ADDRESS) {
    raw.trading.walletAddress = process.env.GMGN_WALLET_ADDRESS;
  }
  if (process.env.GMGN_MODE === "paper" || process.env.GMGN_MODE === "live") {
    raw.mode = process.env.GMGN_MODE;
  }
  if (process.env.GMGN_STRATEGY) {
    raw.strategy = process.env.GMGN_STRATEGY;
  }

  return raw;
}

/**
 * Real trading requires ALL of:
 * 1. config.trading.enableRealTrading === true
 * 2. env GMGN_ENABLE_REAL_TRADING === "true"
 * 3. env GMGN_API_KEY present (non-empty)
 * 4. config.mode === "live"
 */
export function isRealTradingAllowed(config: BotConfig): boolean {
  const flag = process.env.GMGN_ENABLE_REAL_TRADING === "true";
  const key = Boolean(process.env.GMGN_API_KEY?.trim());
  return (
    config.mode === "live" &&
    config.trading.enableRealTrading === true &&
    flag &&
    key
  );
}

export function hasApiKey(): boolean {
  return Boolean(process.env.GMGN_API_KEY?.trim());
}

export function mergeConfig(base: BotConfig, over: Partial<BotConfig>): BotConfig {
  return deepMerge(base as unknown as Record<string, unknown>, over as Record<string, unknown>) as unknown as BotConfig;
}
