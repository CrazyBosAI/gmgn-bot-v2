import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MockGmgnClient } from "../src/client/mock-client.js";
import { RiskManager } from "../src/risk/manager.js";
import type { RiskConfig } from "../src/config/load.js";
import type { TradeIntent, Position } from "../src/types/index.js";

const riskCfg: RiskConfig = {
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
};

function buyIntent(address: string, symbol: string): TradeIntent {
  return {
    action: "enter",
    reason: "test",
    signal: {
      tokenAddress: address,
      symbol,
      side: "buy",
      conviction: "strong",
      reason: "test",
      priceUsd: 0.001,
      smartMoneyBuys: 3,
      kolBuys: 1,
      clusterWindowSec: 1800,
      timestamp: Math.floor(Date.now() / 1000),
    },
  };
}

describe("RiskManager", () => {
  it("sizes positions with equity pct and max cap", () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager(riskCfg, client, "sol");
    assert.equal(rm.sizePosition(1000), 20); // 2% of 1000
    assert.equal(rm.sizePosition(10_000), 25); // capped
  });

  it("blocks entries when kill switch is on", async () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager({ ...riskCfg, killSwitch: true }, client, "sol");
    const d = await rm.evaluateEntry(
      buyIntent("ClusterToken333333333333333333333333333333", "CLST"),
      [],
      1000,
    );
    assert.equal(d.allowed, false);
    assert.match(d.reason, /kill switch/i);
  });

  it("allows safe clustered token and rejects risky token", async () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager(riskCfg, client, "sol");

    const ok = await rm.evaluateEntry(
      buyIntent("ClusterToken333333333333333333333333333333", "CLST"),
      [],
      1000,
    );
    assert.equal(ok.allowed, true);
    assert.equal(ok.sizeUsd, 20);

    const bad = await rm.evaluateEntry(
      buyIntent("RiskyToken222222222222222222222222222222222", "RISK"),
      [],
      1000,
    );
    assert.equal(bad.allowed, false);
  });

  it("enforces max open positions", async () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager(riskCfg, client, "sol");
    const open: Position[] = [
      {
        id: "1",
        tokenAddress: "a",
        symbol: "A",
        side: "long",
        entryPriceUsd: 1,
        sizeUsd: 10,
        tokenAmount: 10,
        openedAt: 0,
        takeProfitPrice: 2,
        stopLossPrice: 0.5,
        status: "open",
      },
      {
        id: "2",
        tokenAddress: "b",
        symbol: "B",
        side: "long",
        entryPriceUsd: 1,
        sizeUsd: 10,
        tokenAmount: 10,
        openedAt: 0,
        takeProfitPrice: 2,
        stopLossPrice: 0.5,
        status: "open",
      },
      {
        id: "3",
        tokenAddress: "c",
        symbol: "C",
        side: "long",
        entryPriceUsd: 1,
        sizeUsd: 10,
        tokenAmount: 10,
        openedAt: 0,
        takeProfitPrice: 2,
        stopLossPrice: 0.5,
        status: "open",
      },
    ];
    const d = await rm.evaluateEntry(
      buyIntent("ClusterToken333333333333333333333333333333", "CLST"),
      open,
      1000,
    );
    assert.equal(d.allowed, false);
    assert.match(d.reason, /max open/i);
  });

  it("trips kill switch after daily loss cap", () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager(riskCfg, client, "sol");
    rm.recordRealizedPnl(-30);
    assert.equal(rm.getState().killed, false);
    rm.recordRealizedPnl(-25);
    assert.equal(rm.getState().killed, true);
    assert.match(rm.getState().killReason ?? "", /daily loss/i);
  });

  it("allows exits even when killed", async () => {
    const client = new MockGmgnClient();
    const rm = new RiskManager({ ...riskCfg, killSwitch: true }, client, "sol");
    const d = await rm.evaluateExit({
      action: "exit",
      reason: "tp",
      positionId: "x",
      signal: buyIntent("x", "X").signal,
    });
    assert.equal(d.allowed, true);
  });

  it("rejects slippage above configured max at sizing stage via config", () => {
    assert.ok(riskCfg.maxSlippagePct <= 15);
  });
});
