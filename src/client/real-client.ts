import { spawn } from "node:child_process";
import type { GmgnClient } from "./gmgn-client.js";
import type {
  Chain,
  ContractDdSummary,
  DevScoreSummary,
  HolderSummary,
  QuoteRequest,
  QuoteResult,
  SwapRequest,
  SwapResult,
  TokenInfo,
  TokenSecurity,
  TrackTrade,
  TradeSide,
} from "../types/index.js";
import type { Logger } from "../utils/logger.js";

/**
 * Real GMGN client that shells out to `gmgn-cli` with `--raw`.
 *
 * UNVERIFIED until a funded wallet API key exists. Documented surface from
 * GMGNAI/gmgn-skills (gmgn-track, gmgn-token, gmgn-swap, gmgn-contract-dd, etc.).
 *
 * Security:
 * - Never passes GMGN_API_KEY / GMGN_PRIVATE_KEY on argv (CLI reads env / ~/.config/gmgn/.env)
 * - Never logs env secrets
 * - Swaps require explicit allowRealSwaps=true (wired from dual enable flags)
 */
export class RealGmgnClient implements GmgnClient {
  readonly kind = "real" as const;

  constructor(
    private opts: {
      logger: Logger;
      allowRealSwaps: boolean;
      cliBin?: string;
      timeoutMs?: number;
    },
  ) {}

  private bin(): string {
    return this.opts.cliBin ?? "gmgn-cli";
  }

  private async run(args: string[]): Promise<unknown> {
    const bin = this.bin();
    this.opts.logger.debug("gmgn-cli invoke", { args: args.filter((a) => a !== "--raw") });

    return new Promise((resolve, reject) => {
      const child = spawn(bin, args, {
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGTERM");
        reject(new Error(`gmgn-cli timed out: ${args.join(" ")}`));
      }, this.opts.timeoutMs ?? 60_000);

      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(
          new Error(
            `Failed to spawn ${bin}: ${err.message}. Install with: npm install -g gmgn-cli`,
          ),
        );
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(
            new Error(
              `gmgn-cli exited ${code}: ${stderr.trim() || stdout.trim() || "no output"}`,
            ),
          );
          return;
        }
        try {
          const text = stdout.trim();
          resolve(text ? JSON.parse(text) : {});
        } catch (e) {
          reject(
            new Error(
              `Failed to parse gmgn-cli JSON: ${(e as Error).message}`,
            ),
          );
        }
      });
    });
  }

  private num(v: unknown, fallback = 0): number {
    if (v === null || v === undefined || v === "") return fallback;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  private mapTrackList(raw: unknown, source: TrackTrade["source"]): TrackTrade[] {
    const list = (raw as { list?: unknown[] })?.list ?? (Array.isArray(raw) ? raw : []);
    return list.map((item) => {
      const t = item as Record<string, unknown>;
      const baseToken = (t.base_token ?? {}) as Record<string, unknown>;
      const makerInfo = (t.maker_info ?? {}) as Record<string, unknown>;
      const tags = Array.isArray(makerInfo.tags)
        ? (makerInfo.tags as unknown[]).map(String)
        : [];
      return {
        transactionHash: String(t.transaction_hash ?? ""),
        maker: String(t.maker ?? ""),
        side: (String(t.side ?? "buy") as TradeSide),
        baseAddress: String(t.base_address ?? ""),
        symbol: String(baseToken.symbol ?? "UNK"),
        amountUsd: this.num(t.amount_usd),
        tokenAmount: this.num(t.token_amount ?? t.base_amount),
        priceUsd: this.num(t.price_usd),
        isOpenOrClose: this.num(t.is_open_or_close),
        timestamp: this.num(t.timestamp),
        tags,
        source,
      };
    });
  }

  async getSmartMoneyTrades(chain: Chain, limit: number): Promise<TrackTrade[]> {
    const raw = await this.run([
      "track",
      "smartmoney",
      "--chain",
      chain,
      "--limit",
      String(limit),
      "--side",
      "buy",
      "--raw",
    ]);
    return this.mapTrackList(raw, "smartmoney");
  }

  async getKolTrades(chain: Chain, limit: number): Promise<TrackTrade[]> {
    const raw = await this.run([
      "track",
      "kol",
      "--chain",
      chain,
      "--limit",
      String(limit),
      "--side",
      "buy",
      "--raw",
    ]);
    return this.mapTrackList(raw, "kol");
  }

  async getTokenInfo(chain: Chain, address: string): Promise<TokenInfo> {
    const raw = (await this.run([
      "token",
      "info",
      "--chain",
      chain,
      "--address",
      address,
      "--raw",
    ])) as Record<string, unknown>;
    const price = (raw.price ?? {}) as Record<string, unknown>;
    const stat = (raw.stat ?? {}) as Record<string, unknown>;
    const tags = (raw.wallet_tags_stat ?? {}) as Record<string, unknown>;
    const dev = (raw.dev ?? {}) as Record<string, unknown>;
    const priceUsd = this.num(price.price);
    const circ = this.num(raw.circulating_supply ?? raw.total_supply);
    return {
      address: String(raw.address ?? address),
      symbol: String(raw.symbol ?? ""),
      name: String(raw.name ?? ""),
      decimals: this.num(raw.decimals, 6),
      priceUsd,
      liquidityUsd: this.num(raw.liquidity),
      marketCapUsd: priceUsd * circ,
      holderCount: this.num(raw.holder_count ?? stat.holder_count),
      top10HolderRate: this.num(stat.top_10_holder_rate),
      smartWallets: this.num(tags.smart_wallets),
      renownedWallets: this.num(tags.renowned_wallets),
      creatorAddress: dev.creator_address ? String(dev.creator_address) : undefined,
    };
  }

  async getTokenSecurity(chain: Chain, address: string): Promise<TokenSecurity> {
    const raw = (await this.run([
      "token",
      "security",
      "--chain",
      chain,
      "--address",
      address,
      "--raw",
    ])) as Record<string, unknown>;
    const hp = raw.is_honeypot;
    return {
      address,
      isHoneypot: hp === "yes" || hp === 1 || hp === "1" || hp === true,
      rugRatio: raw.rug_ratio === "" || raw.rug_ratio == null ? null : this.num(raw.rug_ratio),
      renouncedMint:
        raw.renounced_mint === true || raw.renounced_mint === 1 || raw.renounced_mint === "1",
      renouncedFreeze:
        raw.renounced_freeze_account === true ||
        raw.renounced_freeze_account === 1 ||
        raw.renounced_freeze_account === "1",
      top10HolderRate:
        raw.top_10_holder_rate == null ? null : this.num(raw.top_10_holder_rate),
      creatorTokenStatus: raw.creator_token_status
        ? String(raw.creator_token_status)
        : null,
      isWashTrading:
        raw.is_wash_trading === true || raw.is_wash_trading === "true",
      buyTax: raw.buy_tax === "" || raw.buy_tax == null ? null : this.num(raw.buy_tax),
      sellTax: raw.sell_tax === "" || raw.sell_tax == null ? null : this.num(raw.sell_tax),
    };
  }

  async getTokenPriceUsd(chain: Chain, address: string): Promise<number> {
    const info = await this.getTokenInfo(chain, address);
    return info.priceUsd;
  }

  /**
   * Approximate contract DD using token security + info fields.
   * Full gmgn-contract-dd scoring script is not invoked here (unverified without key).
   */
  async scoreContract(chain: Chain, address: string): Promise<ContractDdSummary> {
    const [info, sec] = await Promise.all([
      this.getTokenInfo(chain, address),
      this.getTokenSecurity(chain, address),
    ]);
    const reasons: string[] = [];
    let score = 100;
    let hardStop = false;

    if (sec.isHoneypot) {
      hardStop = true;
      score = 0;
      reasons.push("honeypot");
    }
    if (sec.rugRatio != null && sec.rugRatio > 0.3) {
      hardStop = true;
      score = Math.min(score, 20);
      reasons.push(`rug_ratio=${sec.rugRatio}`);
    } else if (sec.rugRatio != null && sec.rugRatio > 0.1) {
      score -= 20;
      reasons.push(`elevated rug_ratio=${sec.rugRatio}`);
    }
    if (sec.top10HolderRate != null && sec.top10HolderRate > 0.5) {
      score -= 25;
      reasons.push(`top10=${sec.top10HolderRate}`);
    } else if (sec.top10HolderRate != null && sec.top10HolderRate > 0.3) {
      score -= 10;
    }
    if (info.liquidityUsd < 10_000) {
      score -= 30;
      reasons.push(`low liquidity=${info.liquidityUsd}`);
    } else if (info.liquidityUsd < 50_000) {
      score -= 10;
    }
    if (chain === "sol") {
      if (sec.renouncedMint === false) {
        score -= 20;
        reasons.push("mint not renounced");
      }
      if (sec.renouncedFreeze === false) {
        score -= 15;
        reasons.push("freeze not renounced");
      }
    }
    if (sec.isWashTrading) {
      score -= 25;
      reasons.push("wash trading");
    }
    score = Math.max(0, Math.min(100, score));
    return {
      address,
      score,
      band: hardStop || score < 50 ? "fail" : score >= 70 ? "pass" : "caution",
      hardStop,
      reasons,
    };
  }

  /**
   * Minimal creator score from token info creator fields.
   * Full gmgn-dev-score script (portfolio created-tokens walk) is unverified without key.
   */
  async scoreDev(chain: Chain, creatorAddress: string): Promise<DevScoreSummary> {
    void chain;
    // Without private history walk, return a neutral "not fully scored" marker.
    this.opts.logger.warn(
      "RealGmgnClient.scoreDev is a stub until API key + full dev-score script are available",
      { creatorPrefix: creatorAddress.slice(0, 6) },
    );
    return {
      creatorAddress,
      total: 50,
      conduct: 50,
      power: 50,
      band: "unverified_stub",
      scored: false,
    };
  }

  async analyzeHolders(chain: Chain, address: string): Promise<HolderSummary> {
    const info = await this.getTokenInfo(chain, address);
    const top10 = info.top10HolderRate;
    const recommended = top10 <= 0.3 && info.holderCount >= 150;
    return {
      address,
      rating: recommended ? "Normal" : "Caution",
      top10FloatPct: top10 * 100,
      riskWalletPct: null,
      recommended,
      notes: [
        `holders=${info.holderCount}`,
        `top10=${(top10 * 100).toFixed(1)}%`,
        "full holder-analysis script not invoked (API key pending)",
      ],
    };
  }

  async getQuote(req: QuoteRequest): Promise<QuoteResult> {
    const raw = (await this.run([
      "order",
      "quote",
      "--chain",
      req.chain,
      "--from",
      req.from,
      "--input-token",
      req.inputToken,
      "--output-token",
      req.outputToken,
      "--amount",
      req.amountSmallestUnit,
      "--slippage",
      String(Math.round(req.slippagePct)),
      "--raw",
    ])) as Record<string, unknown>;
    return {
      inputToken: String(raw.input_token ?? req.inputToken),
      outputToken: String(raw.output_token ?? req.outputToken),
      inputAmount: String(raw.input_amount ?? req.amountSmallestUnit),
      outputAmount: String(raw.output_amount ?? "0"),
      minOutputAmount: String(raw.min_output_amount ?? "0"),
      slippage: this.num(raw.slippage, req.slippagePct),
      priceUsd: 0,
    };
  }

  async swap(req: SwapRequest): Promise<SwapResult> {
    if (!this.opts.allowRealSwaps) {
      throw new Error(
        "Real swaps disabled. Set trading.enableRealTrading=true, GMGN_ENABLE_REAL_TRADING=true, mode=live, and GMGN_API_KEY.",
      );
    }
    const args = [
      "swap",
      "--chain",
      req.chain,
      "--from",
      req.from,
      "--input-token",
      req.inputToken,
      "--output-token",
      req.outputToken,
      "--amount",
      req.amountSmallestUnit,
      "--slippage",
      String(Math.round(req.slippagePct)),
      "--raw",
    ];
    if (req.antiMev !== false) args.push("--anti-mev");

    const raw = (await this.run(args)) as Record<string, unknown>;
    const report = (raw.report ?? {}) as Record<string, unknown>;
    return {
      orderId: String(raw.order_id ?? ""),
      hash: String(raw.hash ?? ""),
      status: (String(raw.status ?? "pending") as SwapResult["status"]),
      inputAmount: String(report.input_amount ?? req.amountSmallestUnit),
      outputAmount: String(report.output_amount ?? "0"),
      priceUsd: this.num(report.price_usd),
      simulated: false,
    };
  }

  async getOrderStatus(chain: Chain, orderId: string): Promise<SwapResult> {
    const raw = (await this.run([
      "order",
      "get",
      "--chain",
      chain,
      "--order-id",
      orderId,
      "--raw",
    ])) as Record<string, unknown>;
    const report = (raw.report ?? {}) as Record<string, unknown>;
    return {
      orderId: String(raw.order_id ?? orderId),
      hash: String(raw.hash ?? ""),
      status: (String(raw.status ?? "pending") as SwapResult["status"]),
      inputAmount: String(report.input_amount ?? "0"),
      outputAmount: String(report.output_amount ?? "0"),
      priceUsd: this.num(report.price_usd),
      simulated: false,
    };
  }
}
