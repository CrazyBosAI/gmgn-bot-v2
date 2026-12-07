import type { RiskConfig } from "../config/load.js";
import type { GmgnClient } from "../client/gmgn-client.js";
import type { Chain, Position, Signal, TradeIntent } from "../types/index.js";

export interface RiskState {
  dayKey: string;
  realizedPnlUsd: number;
  killed: boolean;
  killReason?: string;
}

export interface RiskDecision {
  allowed: boolean;
  reason: string;
  sizeUsd: number;
  takeProfitPct: number;
  stopLossPct: number;
  slippagePct: number;
}

function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export class RiskManager {
  private state: RiskState;

  constructor(
    private risk: RiskConfig,
    private client: GmgnClient,
    private chain: Chain,
    initial?: Partial<RiskState>,
  ) {
    this.state = {
      dayKey: todayKey(),
      realizedPnlUsd: 0,
      killed: risk.killSwitch,
      killReason: risk.killSwitch ? "config.risk.killSwitch=true" : undefined,
      ...initial,
    };
  }

  getState(): RiskState {
    this.rollDay();
    return { ...this.state };
  }

  activateKillSwitch(reason: string): void {
    this.state.killed = true;
    this.state.killReason = reason;
  }

  clearKillSwitch(): void {
    this.state.killed = false;
    this.state.killReason = undefined;
  }

  recordRealizedPnl(pnlUsd: number): void {
    this.rollDay();
    this.state.realizedPnlUsd += pnlUsd;
    if (this.state.realizedPnlUsd <= -Math.abs(this.risk.maxDailyLossUsd)) {
      this.activateKillSwitch(
        `daily loss cap hit (${this.state.realizedPnlUsd.toFixed(2)} <= -${this.risk.maxDailyLossUsd})`,
      );
    }
  }

  private rollDay(): void {
    const key = todayKey();
    if (key !== this.state.dayKey) {
      this.state.dayKey = key;
      this.state.realizedPnlUsd = 0;
      // kill switch from daily loss clears on new day unless config killSwitch
      if (this.state.killReason?.startsWith("daily loss") && !this.risk.killSwitch) {
        this.state.killed = false;
        this.state.killReason = undefined;
      }
    }
  }

  /** Position size from equity and caps. */
  sizePosition(equityUsd: number): number {
    const raw = equityUsd * this.risk.positionSizePct;
    return Math.max(0, Math.min(raw, this.risk.maxPositionUsd));
  }

  /**
   * Gate an entry intent. Runs safety filters via the GMGN client.
   */
  async evaluateEntry(
    intent: TradeIntent,
    openPositions: Position[],
    equityUsd: number,
  ): Promise<RiskDecision> {
    this.rollDay();
    const tp = this.risk.takeProfitPct;
    const sl = this.risk.stopLossPct;
    const slip = this.risk.maxSlippagePct;

    if (intent.action !== "enter") {
      return {
        allowed: false,
        reason: `not an entry (${intent.action})`,
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    if (this.state.killed || this.risk.killSwitch) {
      return {
        allowed: false,
        reason: `kill switch: ${this.state.killReason ?? "enabled"}`,
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    if (this.state.realizedPnlUsd <= -Math.abs(this.risk.maxDailyLossUsd)) {
      this.activateKillSwitch("daily loss cap");
      return {
        allowed: false,
        reason: "daily loss cap",
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    if (openPositions.length >= this.risk.maxOpenPositions) {
      return {
        allowed: false,
        reason: `max open positions (${this.risk.maxOpenPositions})`,
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    if (openPositions.some((p) => p.tokenAddress === intent.signal.tokenAddress)) {
      return {
        allowed: false,
        reason: "already in position",
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    const sizeUsd = this.sizePosition(equityUsd);
    if (sizeUsd <= 0) {
      return {
        allowed: false,
        reason: "position size is zero",
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    const safety = await this.runSafetyFilters(intent.signal);
    if (!safety.ok) {
      return {
        allowed: false,
        reason: safety.reason,
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }

    return {
      allowed: true,
      reason: "passed risk checks",
      sizeUsd,
      takeProfitPct: tp,
      stopLossPct: sl,
      slippagePct: slip,
    };
  }

  async evaluateExit(intent: TradeIntent): Promise<RiskDecision> {
    this.rollDay();
    const tp = this.risk.takeProfitPct;
    const sl = this.risk.stopLossPct;
    const slip = this.risk.maxSlippagePct;
    if (intent.action !== "exit") {
      return {
        allowed: false,
        reason: "not an exit",
        sizeUsd: 0,
        takeProfitPct: tp,
        stopLossPct: sl,
        slippagePct: slip,
      };
    }
    // Exits always allowed even under kill switch (flatten risk)
    return {
      allowed: true,
      reason: intent.reason,
      sizeUsd: 0,
      takeProfitPct: tp,
      stopLossPct: sl,
      slippagePct: slip,
    };
  }

  private async runSafetyFilters(
    signal: Signal,
  ): Promise<{ ok: boolean; reason: string }> {
    const addr = signal.tokenAddress;
    const [info, sec, dd, holders] = await Promise.all([
      this.client.getTokenInfo(this.chain, addr),
      this.client.getTokenSecurity(this.chain, addr),
      this.client.scoreContract(this.chain, addr),
      this.client.analyzeHolders(this.chain, addr),
    ]);

    if (sec.isHoneypot) return { ok: false, reason: "honeypot" };
    if (dd.hardStop) return { ok: false, reason: `contract hard stop: ${dd.reasons.join(",")}` };
    if (dd.score < this.risk.minContractScore) {
      return { ok: false, reason: `contract score ${dd.score} < ${this.risk.minContractScore}` };
    }
    if (sec.rugRatio != null && sec.rugRatio > this.risk.maxRugRatio) {
      return { ok: false, reason: `rug_ratio ${sec.rugRatio} > ${this.risk.maxRugRatio}` };
    }
    if (info.liquidityUsd < this.risk.minLiquidityUsd) {
      return {
        ok: false,
        reason: `liquidity ${info.liquidityUsd} < ${this.risk.minLiquidityUsd}`,
      };
    }
    if (
      sec.top10HolderRate != null &&
      sec.top10HolderRate > this.risk.maxTop10HolderRate
    ) {
      return {
        ok: false,
        reason: `top10 ${sec.top10HolderRate} > ${this.risk.maxTop10HolderRate}`,
      };
    }
    if (!holders.recommended) {
      return { ok: false, reason: `holder analysis: ${holders.rating}` };
    }

    if (info.creatorAddress) {
      const dev = await this.client.scoreDev(this.chain, info.creatorAddress);
      if (dev.scored && dev.conduct < this.risk.minDevConductScore) {
        return {
          ok: false,
          reason: `dev conduct ${dev.conduct} < ${this.risk.minDevConductScore}`,
        };
      }
    }

    return { ok: true, reason: "safety ok" };
  }
}
