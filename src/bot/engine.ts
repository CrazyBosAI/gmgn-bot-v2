import type { BotConfig } from "../config/load.js";
import { isRealTradingAllowed } from "../config/load.js";
import type { GmgnClient } from "../client/gmgn-client.js";
import { MockGmgnClient } from "../client/mock-client.js";
import type { Strategy } from "../strategy/types.js";
import { RiskManager } from "../risk/manager.js";
import { PaperPortfolio } from "./paper-portfolio.js";
import type { Logger } from "../utils/logger.js";
import type { Position, Signal } from "../types/index.js";

export interface DashboardState {
  status: "running" | "stopped" | "starting";
  mode: "paper" | "live";
  chain: string;
  strategy: string;
  clientKind: "mock" | "real";
  realTradingAllowed: false;
  startedAt: string | null;
  lastScanAt: string | null;
  pollIntervalMs: number;
  equityUsd: number;
  cashUsd: number;
  startingBalanceUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  openPositions: Position[];
  closedTrades: Position[];
  risk: {
    killSwitch: boolean;
    killReason?: string;
    dayKey: string;
    dailyRealizedPnlUsd: number;
    maxPositionUsd: number;
    positionSizePct: number;
    maxOpenPositions: number;
    takeProfitPct: number;
    stopLossPct: number;
    maxDailyLossUsd: number;
    maxSlippagePct: number;
    minLiquidityUsd: number;
    minContractScore: number;
  };
  recentSignals: Signal[];
  recentLogs: ReturnType<Logger["recent"]>;
  simulationLabel?: string;
  simulationTick?: number;
  simulationNote?: string;
}

export class BotEngine {
  private running = false;
  private timer?: ReturnType<typeof setTimeout>;
  private startedAt: string | null = null;
  private lastScanAt: string | null = null;
  private recentSignals: Signal[] = [];
  readonly portfolio: PaperPortfolio;
  readonly risk: RiskManager;

  constructor(
    private config: BotConfig,
    private client: GmgnClient,
    private strategy: Strategy,
    private logger: Logger,
  ) {
    this.portfolio = new PaperPortfolio(config.paper.startingBalanceUsd);
    this.risk = new RiskManager(config.risk, client, config.chain);
  }

  isRunning(): boolean {
    return this.running;
  }

  async getMarks(): Promise<Map<string, number>> {
    const marks = new Map<string, number>();
    for (const p of this.portfolio.getOpenPositions()) {
      try {
        marks.set(
          p.tokenAddress,
          await this.client.getTokenPriceUsd(this.config.chain, p.tokenAddress),
        );
      } catch {
        marks.set(p.tokenAddress, p.entryPriceUsd);
      }
    }
    return marks;
  }

  async getDashboardState(): Promise<DashboardState> {
    const marks = await this.getMarks();
    const open = this.portfolio.getOpenPositions();
    const closed = this.portfolio.getClosedPositions();
    const cash = this.portfolio.getCashUsd();
    const equity = this.portfolio.equityUsd(marks);
    const openCost = open.reduce((s, p) => s + p.sizeUsd, 0);
    const openValue = open.reduce(
      (s, p) => s + p.tokenAmount * (marks.get(p.tokenAddress) ?? p.entryPriceUsd),
      0,
    );
    const realized = closed.reduce((s, p) => s + (p.pnlUsd ?? 0), 0);
    const riskState = this.risk.getState();

    return {
      status: this.running ? "running" : "stopped",
      mode: "paper",
      chain: this.config.chain,
      strategy: this.strategy.id,
      clientKind: this.client.kind,
      realTradingAllowed: false,
      startedAt: this.startedAt,
      lastScanAt: this.lastScanAt,
      pollIntervalMs: this.config.pollIntervalMs,
      equityUsd: Number(equity.toFixed(2)),
      cashUsd: Number(cash.toFixed(2)),
      startingBalanceUsd: this.config.paper.startingBalanceUsd,
      realizedPnlUsd: Number(realized.toFixed(2)),
      unrealizedPnlUsd: Number((openValue - openCost).toFixed(2)),
      openPositions: open.map((p) => ({
        ...p,
        // attach mark for UI without mutating type heavily — keep as Position
      })),
      closedTrades: closed.slice(-50).reverse(),
      risk: {
        killSwitch: riskState.killed || this.config.risk.killSwitch,
        killReason: riskState.killReason,
        dayKey: riskState.dayKey,
        dailyRealizedPnlUsd: riskState.realizedPnlUsd,
        maxPositionUsd: this.config.risk.maxPositionUsd,
        positionSizePct: this.config.risk.positionSizePct,
        maxOpenPositions: this.config.risk.maxOpenPositions,
        takeProfitPct: this.config.risk.takeProfitPct,
        stopLossPct: this.config.risk.stopLossPct,
        maxDailyLossUsd: this.config.risk.maxDailyLossUsd,
        maxSlippagePct: this.config.risk.maxSlippagePct,
        minLiquidityUsd: this.config.risk.minLiquidityUsd,
        minContractScore: this.config.risk.minContractScore,
      },
      recentSignals: this.recentSignals.slice(0, 20),
      recentLogs: this.logger.recent(40),
    };
  }

  async runOnce(opts?: { rng?: () => number; nowMs?: number }): Promise<void> {
    const rand = opts?.rng ?? Math.random;
    // Nudge paper prices so TP/SL and marks move over time
    if (this.client instanceof MockGmgnClient) {
      for (const p of this.portfolio.getOpenPositions()) {
        const drift = (rand() - 0.48) * 0.04; // slight upward bias
        this.client.bumpPrice(p.tokenAddress, drift);
      }
    }
    if (opts?.nowMs != null) {
      for (const p of this.portfolio.getOpenPositions()) {
        // Keep openedAt stable relative to simulated clock when replaying
        if (!Number.isFinite(p.openedAt) || p.openedAt > opts.nowMs) {
          p.openedAt = opts.nowMs;
        }
      }
    }

    const open = this.portfolio.getOpenPositions();
    const marks = new Map<string, number>();
    for (const p of open) {
      try {
        marks.set(
          p.tokenAddress,
          await this.client.getTokenPriceUsd(this.config.chain, p.tokenAddress),
        );
      } catch (e) {
        this.logger.warn("mark price failed", {
          token: p.symbol,
          err: (e as Error).message,
        });
      }
    }
    const equity = this.portfolio.equityUsd(marks);

    const ctx = {
      client: this.client,
      config: this.config,
      openPositions: open,
      equityUsd: equity,
    };

    const signals = await this.strategy.scan(ctx);
    this.recentSignals = signals;
    this.lastScanAt = new Date().toISOString();
    this.logger.info("scan complete", {
      signals: signals.length,
      equityUsd: Number(equity.toFixed(2)),
      openPositions: open.length,
    });

    const intents = await this.strategy.decide(ctx, signals);

    for (const intent of intents) {
      if (intent.action === "hold") {
        this.logger.debug("hold", {
          token: intent.signal.symbol,
          reason: intent.reason,
        });
        continue;
      }

      if (intent.action === "exit" && intent.positionId) {
        const decision = await this.risk.evaluateExit(intent);
        if (!decision.allowed) continue;
        await this.executeExit(intent.positionId, intent.signal.priceUsd, intent.reason);
        continue;
      }

      if (intent.action === "enter") {
        const decision = await this.risk.evaluateEntry(
          intent,
          this.portfolio.getOpenPositions(),
          equity,
        );
        if (!decision.allowed) {
          this.logger.info("entry blocked", {
            token: intent.signal.symbol,
            reason: decision.reason,
          });
          continue;
        }
        await this.executeEntry(
          intent.signal.tokenAddress,
          intent.signal.symbol,
          intent.signal.priceUsd,
          decision.sizeUsd,
          decision.takeProfitPct,
          decision.stopLossPct,
          decision.slippagePct,
        );
      }
    }
  }

  private async executeEntry(
    tokenAddress: string,
    symbol: string,
    priceUsd: number,
    sizeUsd: number,
    takeProfitPct: number,
    stopLossPct: number,
    slippagePct: number,
  ): Promise<Position> {
    // Dashboard / paper server never places live swaps
    if (isRealTradingAllowed(this.config) && this.client.kind === "real") {
      throw new Error("Live trading is disabled in the dashboard process");
    }

    const quote = await this.client.getQuote({
      chain: this.config.chain,
      from: this.config.trading.walletAddress || "PaperWallet1111111111111111111111111111111",
      inputToken: this.config.trading.quoteToken,
      outputToken: tokenAddress,
      amountSmallestUnit: String(
        Math.floor((sizeUsd / 150) * 10 ** this.config.trading.quoteDecimals),
      ),
      slippagePct,
    });
    const fill =
      (
        await this.client.swap({
          chain: this.config.chain,
          from: this.config.trading.walletAddress || "PaperWallet1111111111111111111111111111111",
          inputToken: this.config.trading.quoteToken,
          outputToken: tokenAddress,
          amountSmallestUnit: quote.inputAmount,
          slippagePct,
        })
      ).priceUsd || priceUsd;

    const pos = this.portfolio.openLong({
      tokenAddress,
      symbol,
      entryPriceUsd: fill,
      sizeUsd,
      takeProfitPct,
      stopLossPct,
    });
    this.logger.info("paper entry", {
      symbol,
      sizeUsd,
      entry: fill,
      tp: pos.takeProfitPrice,
      sl: pos.stopLossPrice,
    });
    return pos;
  }

  private async executeExit(
    positionId: string,
    priceUsd: number,
    reason: string,
  ): Promise<void> {
    const closed = this.portfolio.closePosition(positionId, priceUsd, reason);
    this.risk.recordRealizedPnl(closed.pnlUsd ?? 0);
    this.logger.info("exit", {
      symbol: closed.symbol,
      reason,
      pnlUsd: closed.pnlUsd,
      exit: priceUsd,
    });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.startedAt = new Date().toISOString();
    this.logger.info("bot started", {
      mode: "paper",
      strategy: this.strategy.id,
      client: this.client.kind,
      realTrading: false,
    });
    const loop = async () => {
      if (!this.running) return;
      try {
        await this.runOnce();
      } catch (e) {
        this.logger.error("loop error", { err: (e as Error).message });
      }
      if (this.running) {
        this.timer = setTimeout(loop, this.config.pollIntervalMs);
      }
    };
    void loop();
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.logger.info("bot stopped");
  }
}
