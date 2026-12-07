import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPaperSnapshot } from "../src/sim/paper-snapshot.js";

describe("paper snapshot (serverless)", () => {
  it("is deterministic for the same timestamp", async () => {
    const t = 1_735_000_000_000;
    const a = await buildPaperSnapshot(t);
    const b = await buildPaperSnapshot(t);
    assert.equal(a.simulationLabel, "paper simulation");
    assert.equal(a.mode, "paper");
    assert.equal(a.realTradingAllowed, false);
    assert.equal(a.simulationTick, b.simulationTick);
    assert.equal(a.equityUsd, b.equityUsd);
    assert.equal(a.cashUsd, b.cashUsd);
    assert.equal(a.openPositions.length, b.openPositions.length);
    assert.ok(a.openPositions.length >= 1);
  });

  it("advances across ticks", async () => {
    const t0 = 1_735_000_000_000;
    const t1 = t0 + 12_000 * 20;
    const a = await buildPaperSnapshot(t0);
    const b = await buildPaperSnapshot(t1);
    assert.notEqual(a.simulationTick, b.simulationTick);
  });
});
