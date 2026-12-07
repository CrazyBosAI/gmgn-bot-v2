import { randomUUID } from "node:crypto";
import type { Position } from "../types/index.js";

export class PaperPortfolio {
  private cashUsd: number;
  private positions: Position[] = [];
  private closed: Position[] = [];

  constructor(startingBalanceUsd: number) {
    this.cashUsd = startingBalanceUsd;
  }

  getCashUsd(): number {
    return this.cashUsd;
  }

  getOpenPositions(): Position[] {
    return this.positions.filter((p) => p.status === "open");
  }

  getClosedPositions(): Position[] {
    return [...this.closed];
  }

  equityUsd(markPrices: Map<string, number>): number {
    let eq = this.cashUsd;
    for (const p of this.getOpenPositions()) {
      const px = markPrices.get(p.tokenAddress) ?? p.entryPriceUsd;
      eq += p.tokenAmount * px;
    }
    return eq;
  }

  openLong(input: {
    tokenAddress: string;
    symbol: string;
    entryPriceUsd: number;
    sizeUsd: number;
    takeProfitPct: number;
    stopLossPct: number;
  }): Position {
    if (input.sizeUsd > this.cashUsd) {
      throw new Error(
        `Insufficient paper cash: need ${input.sizeUsd}, have ${this.cashUsd}`,
      );
    }
    const tokenAmount = input.sizeUsd / input.entryPriceUsd;
    this.cashUsd -= input.sizeUsd;
    const pos: Position = {
      id: randomUUID(),
      tokenAddress: input.tokenAddress,
      symbol: input.symbol,
      side: "long",
      entryPriceUsd: input.entryPriceUsd,
      sizeUsd: input.sizeUsd,
      tokenAmount,
      openedAt: Date.now(),
      takeProfitPrice: input.entryPriceUsd * (1 + input.takeProfitPct),
      stopLossPrice: input.entryPriceUsd * (1 - input.stopLossPct),
      status: "open",
    };
    this.positions.push(pos);
    return pos;
  }

  closePosition(
    positionId: string,
    exitPriceUsd: number,
    reason: string,
  ): Position {
    const idx = this.positions.findIndex((p) => p.id === positionId && p.status === "open");
    if (idx < 0) throw new Error(`Position not found: ${positionId}`);
    const pos = this.positions[idx]!;
    const proceeds = pos.tokenAmount * exitPriceUsd;
    const pnl = proceeds - pos.sizeUsd;
    this.cashUsd += proceeds;
    const closed: Position = {
      ...pos,
      status: "closed",
      exitPriceUsd,
      exitReason: reason,
      closedAt: Date.now(),
      pnlUsd: pnl,
    };
    this.positions.splice(idx, 1);
    this.closed.push(closed);
    return closed;
  }

  snapshot(): {
    cashUsd: number;
    open: Position[];
    closed: Position[];
  } {
    return {
      cashUsd: this.cashUsd,
      open: this.getOpenPositions(),
      closed: this.getClosedPositions(),
    };
  }
}
