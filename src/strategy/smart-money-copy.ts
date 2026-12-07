import type { Strategy, StrategyContext } from "./types.js";
import type { Signal, TradeIntent, TrackTrade } from "../types/index.js";

function conviction(
  smartBuys: number,
  kolBuys: number,
  hasFullOpen: boolean,
): Signal["conviction"] {
  if (smartBuys >= 3 && (hasFullOpen || kolBuys >= 1)) return "very_strong";
  if (smartBuys >= 3) return "strong";
  if (smartBuys >= 2 || (smartBuys >= 1 && hasFullOpen)) return "medium";
  if (kolBuys >= 1 || smartBuys >= 1) return "weak";
  return "weak";
}

function clusterSignals(
  trades: TrackTrade[],
  windowSec: number,
  minTradeUsd: number,
  nowSec: number,
): Signal[] {
  const buys = trades.filter(
    (t) =>
      t.side === "buy" &&
      t.amountUsd >= minTradeUsd &&
      nowSec - t.timestamp <= windowSec,
  );

  const byToken = new Map<string, TrackTrade[]>();
  for (const t of buys) {
    const list = byToken.get(t.baseAddress) ?? [];
    list.push(t);
    byToken.set(t.baseAddress, list);
  }

  const signals: Signal[] = [];
  for (const [address, list] of byToken) {
    const smartMakers = new Set(
      list.filter((t) => t.source === "smartmoney").map((t) => t.maker),
    );
    const kolMakers = new Set(
      list.filter((t) => t.source === "kol").map((t) => t.maker),
    );
    const hasFullOpen = list.some(
      (t) => t.source === "smartmoney" && t.isOpenOrClose === 0,
    );
    const smartBuys = smartMakers.size;
    const kolBuys = kolMakers.size;
    if (smartBuys + kolBuys === 0) continue;

    const latest = list.reduce((a, b) => (a.timestamp > b.timestamp ? a : b));
    const c = conviction(smartBuys, kolBuys, hasFullOpen);
    signals.push({
      tokenAddress: address,
      symbol: latest.symbol,
      side: "buy",
      conviction: c,
      reason: `${smartBuys} smart / ${kolBuys} KOL buys in ${windowSec}s`,
      priceUsd: latest.priceUsd,
      smartMoneyBuys: smartBuys,
      kolBuys,
      clusterWindowSec: windowSec,
      timestamp: latest.timestamp,
      metadata: {
        makers: [...smartMakers, ...kolMakers],
      },
    });
  }

  return signals.sort((a, b) => {
    const rank = { very_strong: 4, strong: 3, medium: 2, weak: 1 };
    return rank[b.conviction] - rank[a.conviction];
  });
}

/**
 * Primary strategy: copy clustered smart-money (and optional KOL) buys,
 * then require contract safety / holder / liquidity gates in the risk layer.
 */
export class SmartMoneyCopyStrategy implements Strategy {
  readonly id = "smart-money-copy";
  readonly name = "Smart Money / KOL Copy (safety-filtered)";

  async scan(ctx: StrategyContext): Promise<Signal[]> {
    const p = ctx.config.strategyParams.smartMoneyCopy;
    const chain = ctx.config.chain;
    const feeds: TrackTrade[] = [];

    if (p.signalSources.includes("smartmoney")) {
      feeds.push(...(await ctx.client.getSmartMoneyTrades(chain, p.trackLimit)));
    }
    if (p.signalSources.includes("kol")) {
      feeds.push(...(await ctx.client.getKolTrades(chain, p.trackLimit)));
    }

    const nowSec = Math.floor(Date.now() / 1000);
    let signals = clusterSignals(feeds, p.clusterWindowSec, p.minTradeUsd, nowSec);

    if (p.preferSmartOverKol) {
      signals = signals.filter(
        (s) => s.smartMoneyBuys >= p.minSmartMoneyBuys || s.conviction !== "weak",
      );
    } else {
      signals = signals.filter(
        (s) => s.smartMoneyBuys + s.kolBuys >= p.minSmartMoneyBuys,
      );
    }

    // Enrich with live price when available
    for (const s of signals) {
      try {
        s.priceUsd = await ctx.client.getTokenPriceUsd(chain, s.tokenAddress);
      } catch {
        // keep trade price
      }
    }
    return signals;
  }

  async decide(ctx: StrategyContext, signals: Signal[]): Promise<TradeIntent[]> {
    const intents: TradeIntent[] = [];
    const openAddrs = new Set(ctx.openPositions.map((p) => p.tokenAddress));

    for (const pos of ctx.openPositions) {
      try {
        const px = await ctx.client.getTokenPriceUsd(ctx.config.chain, pos.tokenAddress);
        if (px >= pos.takeProfitPrice) {
          intents.push({
            action: "exit",
            signal: {
              tokenAddress: pos.tokenAddress,
              symbol: pos.symbol,
              side: "sell",
              conviction: "strong",
              reason: "take-profit",
              priceUsd: px,
              smartMoneyBuys: 0,
              kolBuys: 0,
              clusterWindowSec: 0,
              timestamp: Math.floor(Date.now() / 1000),
            },
            positionId: pos.id,
            reason: `TP hit @ ${px}`,
          });
        } else if (px <= pos.stopLossPrice) {
          intents.push({
            action: "exit",
            signal: {
              tokenAddress: pos.tokenAddress,
              symbol: pos.symbol,
              side: "sell",
              conviction: "strong",
              reason: "stop-loss",
              priceUsd: px,
              smartMoneyBuys: 0,
              kolBuys: 0,
              clusterWindowSec: 0,
              timestamp: Math.floor(Date.now() / 1000),
            },
            positionId: pos.id,
            reason: `SL hit @ ${px}`,
          });
        }
      } catch {
        // skip mark-to-market if price fails
      }
    }

    for (const signal of signals) {
      if (signal.side !== "buy") continue;
      if (openAddrs.has(signal.tokenAddress)) continue;
      if (signal.conviction === "weak") {
        intents.push({
          action: "hold",
          signal,
          reason: "conviction too weak",
        });
        continue;
      }
      intents.push({
        action: "enter",
        signal,
        reason: signal.reason,
      });
    }

    return intents;
  }
}
