import type { GmgnClient } from "../client/gmgn-client.js";
import type { BotConfig } from "../config/load.js";
import type { Position, Signal, TradeIntent } from "../types/index.js";

export interface StrategyContext {
  client: GmgnClient;
  config: BotConfig;
  openPositions: Position[];
  equityUsd: number;
}

export interface Strategy {
  readonly id: string;
  readonly name: string;
  /** Discover candidate signals from GMGN feeds */
  scan(ctx: StrategyContext): Promise<Signal[]>;
  /** Turn signals + open book into actionable intents */
  decide(ctx: StrategyContext, signals: Signal[]): Promise<TradeIntent[]>;
}
