import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { isRealTradingAllowed, loadConfig } from "../src/config/load.js";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { redact } from "../src/utils/redact.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("real trading gates", () => {
  const envKeys = [
    "GMGN_API_KEY",
    "GMGN_ENABLE_REAL_TRADING",
    "GMGN_PRIVATE_KEY",
  ] as const;
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of envKeys) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("defaults to OFF even with API key", () => {
    const config = loadConfig(resolve(__dirname, "../config/default.json"));
    process.env.GMGN_API_KEY = "test-key-not-real";
    config.mode = "live";
    assert.equal(config.trading.enableRealTrading, false);
    assert.equal(isRealTradingAllowed(config), false);
  });

  it("requires config flag + env flag + key + live mode", () => {
    const config = loadConfig(resolve(__dirname, "../config/default.json"));
    config.mode = "live";
    config.trading.enableRealTrading = true;
    process.env.GMGN_API_KEY = "test-key-not-real";
    process.env.GMGN_ENABLE_REAL_TRADING = "true";
    assert.equal(isRealTradingAllowed(config), true);

    config.mode = "paper";
    assert.equal(isRealTradingAllowed(config), false);
  });
});

describe("redact", () => {
  it("strips api key patterns from log strings", () => {
    const s = redact('GMGN_API_KEY=supersecretvalue123 config loaded');
    assert.ok(!s.includes("supersecretvalue123"));
    assert.match(s, /REDACTED/);
  });
});
