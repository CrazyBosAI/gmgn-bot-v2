import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MockGmgnClient } from "../src/client/mock-client.js";
import { PaperPortfolio } from "../src/bot/paper-portfolio.js";
import { BotEngine } from "../src/bot/engine.js";
import { SmartMoneyCopyStrategy } from "../src/strategy/smart-money-copy.js";
import { loadConfig } from "../src/config/load.js";
import { Logger } from "../src/utils/logger.js";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("PaperPortfolio", () => {
  it("opens and closes with PnL", () => {
    const book = new PaperPortfolio(1000);
    const pos = book.openLong({
      tokenAddress: "tok",
      symbol: "TOK",
      entryPriceUsd: 1,
      sizeUsd: 100,
      takeProfitPct: 0.5,
      stopLossPct: 0.2,
    });
    assert.equal(book.getCashUsd(), 900);
    assert.equal(book.getOpenPositions().length, 1);
    assert.equal(pos.takeProfitPrice, 1.5);
    assert.equal(pos.stopLossPrice, 0.8);

    const closed = book.closePosition(pos.id, 1.2, "manual");
    assert.equal(closed.pnlUsd, 20);
    assert.equal(book.getCashUsd(), 1020);
    assert.equal(book.getOpenPositions().length, 0);
  });

  it("rejects oversized entries", () => {
    const book = new PaperPortfolio(50);
    assert.throws(() =>
      book.openLong({
        tokenAddress: "tok",
        symbol: "TOK",
        entryPriceUsd: 1,
        sizeUsd: 100,
        takeProfitPct: 0.5,
        stopLossPct: 0.2,
      }),
    );
  });
});

describe("Paper mode engine", () => {
  it("runs one scan cycle without real credentials", async () => {
    const config = loadConfig(resolve(__dirname, "../config/default.json"));
    config.mode = "paper";
    config.trading.enableRealTrading = false;
    const client = new MockGmgnClient();
    const engine = new BotEngine(
      config,
      client,
      new SmartMoneyCopyStrategy(),
      new Logger("error"),
    );
    await engine.runOnce();
    const snap = engine.portfolio.snapshot();
    // Cluster token should pass filters and open a paper position
    assert.ok(snap.open.length >= 1);
    assert.ok(snap.cashUsd < config.paper.startingBalanceUsd);
    assert.ok(snap.open.every((p) => p.symbol !== "RISK"));
  });

  it("mock client marks fills as simulated", async () => {
    const client = new MockGmgnClient();
    const swap = await client.swap({
      chain: "sol",
      from: "PaperWallet",
      inputToken: "So11111111111111111111111111111111111111112",
      outputToken: "ClusterToken333333333333333333333333333333",
      amountSmallestUnit: "1000000000",
      slippagePct: 5,
    });
    assert.equal(swap.simulated, true);
    assert.equal(swap.status, "simulated");
  });
});

describe("Strategy clustering", () => {
  it("detects strong cluster on CLST", async () => {
    const config = loadConfig(resolve(__dirname, "../config/default.json"));
    const client = new MockGmgnClient();
    const strat = new SmartMoneyCopyStrategy();
    const signals = await strat.scan({
      client,
      config,
      openPositions: [],
      equityUsd: 1000,
    });
    const clst = signals.find((s) => s.symbol === "CLST");
    assert.ok(clst);
    assert.ok(clst!.smartMoneyBuys >= 2);
    assert.ok(["strong", "very_strong", "medium"].includes(clst!.conviction));
  });
});
