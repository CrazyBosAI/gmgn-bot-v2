import { randomUUID } from "node:crypto";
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
} from "../types/index.js";

export interface MockTokenSeed {
  address: string;
  symbol: string;
  name: string;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  holderCount: number;
  top10HolderRate: number;
  smartWallets: number;
  renownedWallets: number;
  creatorAddress: string;
  isHoneypot?: boolean;
  rugRatio?: number;
  contractScore?: number;
  devConduct?: number;
  holderOk?: boolean;
}

const DEFAULT_SEEDS: MockTokenSeed[] = [
  {
    address: "SafeToken1111111111111111111111111111111111",
    symbol: "SAFE",
    name: "Safe Mock",
    priceUsd: 0.0012,
    liquidityUsd: 180_000,
    marketCapUsd: 1_200_000,
    holderCount: 2200,
    top10HolderRate: 0.18,
    smartWallets: 5,
    renownedWallets: 2,
    creatorAddress: "SafeDev11111111111111111111111111111111111",
    rugRatio: 0.05,
    contractScore: 82,
    devConduct: 72,
    holderOk: true,
  },
  {
    address: "RiskyToken222222222222222222222222222222222",
    symbol: "RISK",
    name: "Risky Mock",
    priceUsd: 0.0004,
    liquidityUsd: 12_000,
    marketCapUsd: 90_000,
    holderCount: 80,
    top10HolderRate: 0.62,
    smartWallets: 0,
    renownedWallets: 1,
    creatorAddress: "RiskDev2222222222222222222222222222222222",
    isHoneypot: false,
    rugRatio: 0.45,
    contractScore: 28,
    devConduct: 20,
    holderOk: false,
  },
  {
    address: "ClusterToken333333333333333333333333333333",
    symbol: "CLST",
    name: "Cluster Mock",
    priceUsd: 0.0025,
    liquidityUsd: 95_000,
    marketCapUsd: 850_000,
    holderCount: 1400,
    top10HolderRate: 0.22,
    smartWallets: 4,
    renownedWallets: 1,
    creatorAddress: "ClstDev3333333333333333333333333333333333",
    rugRatio: 0.08,
    contractScore: 76,
    devConduct: 65,
    holderOk: true,
  },
];

function hashNoise(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return (h % 1000) / 1000;
}

export class MockGmgnClient implements GmgnClient {
  readonly kind = "mock" as const;
  private prices = new Map<string, number>();
  private orders = new Map<string, SwapResult>();
  private nowSec: () => number;

  constructor(
    private seeds: MockTokenSeed[] = DEFAULT_SEEDS,
    private opts: {
      simulatedSlippagePct?: number;
      priceNoisePct?: number;
      nowSec?: () => number;
    } = {},
  ) {
    this.nowSec = opts.nowSec ?? (() => Math.floor(Date.now() / 1000));
    for (const s of seeds) this.prices.set(s.address, s.priceUsd);
  }

  seedByAddress(address: string): MockTokenSeed {
    const s = this.seeds.find((x) => x.address === address);
    if (!s) {
      return {
        address,
        symbol: "UNK",
        name: "Unknown",
        priceUsd: this.prices.get(address) ?? 0.0001,
        liquidityUsd: 30_000,
        marketCapUsd: 100_000,
        holderCount: 200,
        top10HolderRate: 0.35,
        smartWallets: 1,
        renownedWallets: 0,
        creatorAddress: "UnknownDev0000000000000000000000000000000",
        rugRatio: 0.2,
        contractScore: 55,
        devConduct: 50,
        holderOk: true,
      };
    }
    return s;
  }

  setPrice(address: string, priceUsd: number): void {
    this.prices.set(address, priceUsd);
  }

  bumpPrice(address: string, pct: number): void {
    const cur = this.prices.get(address) ?? this.seedByAddress(address).priceUsd;
    this.prices.set(address, cur * (1 + pct));
  }

  async getSmartMoneyTrades(chain: Chain, limit: number): Promise<TrackTrade[]> {
    void chain;
    const now = this.nowSec();
    const safe = this.seeds[0]!;
    const cluster = this.seeds[2]!;
    const trades: TrackTrade[] = [
      {
        transactionHash: "mock-sm-1",
        maker: "SmartWalletAAAA111111111111111111111111111",
        side: "buy",
        baseAddress: cluster.address,
        symbol: cluster.symbol,
        amountUsd: 2500,
        tokenAmount: 2500 / cluster.priceUsd,
        priceUsd: cluster.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 120,
        tags: ["smart_degen"],
        source: "smartmoney",
      },
      {
        transactionHash: "mock-sm-2",
        maker: "SmartWalletBBBB222222222222222222222222222",
        side: "buy",
        baseAddress: cluster.address,
        symbol: cluster.symbol,
        amountUsd: 1800,
        tokenAmount: 1800 / cluster.priceUsd,
        priceUsd: cluster.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 300,
        tags: ["smart_degen"],
        source: "smartmoney",
      },
      {
        transactionHash: "mock-sm-3",
        maker: "SmartWalletCCCC333333333333333333333333333",
        side: "buy",
        baseAddress: cluster.address,
        symbol: cluster.symbol,
        amountUsd: 900,
        tokenAmount: 900 / cluster.priceUsd,
        priceUsd: cluster.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 480,
        tags: ["smart_degen"],
        source: "smartmoney",
      },
      {
        transactionHash: "mock-sm-4",
        maker: "SmartWalletDDDD444444444444444444444444444",
        side: "buy",
        baseAddress: safe.address,
        symbol: safe.symbol,
        amountUsd: 1200,
        tokenAmount: 1200 / safe.priceUsd,
        priceUsd: safe.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 600,
        tags: ["smart_degen"],
        source: "smartmoney",
      },
      {
        transactionHash: "mock-sm-5",
        maker: "SmartWalletEEEE555555555555555555555555555",
        side: "buy",
        baseAddress: this.seeds[1]!.address,
        symbol: this.seeds[1]!.symbol,
        amountUsd: 400,
        tokenAmount: 400 / this.seeds[1]!.priceUsd,
        priceUsd: this.seeds[1]!.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 90,
        tags: ["smart_degen"],
        source: "smartmoney",
      },
    ];
    return trades.slice(0, limit);
  }

  async getKolTrades(chain: Chain, limit: number): Promise<TrackTrade[]> {
    void chain;
    const now = this.nowSec();
    const cluster = this.seeds[2]!;
    const trades: TrackTrade[] = [
      {
        transactionHash: "mock-kol-1",
        maker: "KolWalletFFFF6666666666666666666666666666",
        side: "buy",
        baseAddress: cluster.address,
        symbol: cluster.symbol,
        amountUsd: 700,
        tokenAmount: 700 / cluster.priceUsd,
        priceUsd: cluster.priceUsd,
        isOpenOrClose: 0,
        timestamp: now - 200,
        tags: ["kol", "renowned"],
        source: "kol",
      },
    ];
    return trades.slice(0, limit);
  }

  async getTokenInfo(chain: Chain, address: string): Promise<TokenInfo> {
    void chain;
    const s = this.seedByAddress(address);
    return {
      address: s.address,
      symbol: s.symbol,
      name: s.name,
      decimals: 6,
      priceUsd: this.prices.get(address) ?? s.priceUsd,
      liquidityUsd: s.liquidityUsd,
      marketCapUsd: s.marketCapUsd,
      holderCount: s.holderCount,
      top10HolderRate: s.top10HolderRate,
      smartWallets: s.smartWallets,
      renownedWallets: s.renownedWallets,
      creatorAddress: s.creatorAddress,
    };
  }

  async getTokenSecurity(chain: Chain, address: string): Promise<TokenSecurity> {
    void chain;
    const s = this.seedByAddress(address);
    return {
      address,
      isHoneypot: s.isHoneypot ?? false,
      rugRatio: s.rugRatio ?? 0.1,
      renouncedMint: true,
      renouncedFreeze: true,
      top10HolderRate: s.top10HolderRate,
      creatorTokenStatus: s.holderOk ? "creator_close" : "creator_hold",
      isWashTrading: false,
      buyTax: 0,
      sellTax: 0,
    };
  }

  async getTokenPriceUsd(chain: Chain, address: string): Promise<number> {
    void chain;
    const base = this.prices.get(address) ?? this.seedByAddress(address).priceUsd;
    const noise = this.opts.priceNoisePct ?? 0.5;
    const n = (hashNoise(address + String(this.nowSec())) - 0.5) * 2 * (noise / 100);
    return base * (1 + n);
  }

  async scoreContract(chain: Chain, address: string): Promise<ContractDdSummary> {
    void chain;
    const s = this.seedByAddress(address);
    const score = s.contractScore ?? 50;
    return {
      address,
      score,
      band: score >= 70 ? "pass" : score >= 50 ? "caution" : "fail",
      hardStop: Boolean(s.isHoneypot) || (s.rugRatio ?? 0) > 0.3,
      reasons: score >= 70 ? ["mock: clean"] : ["mock: elevated risk"],
    };
  }

  async scoreDev(chain: Chain, creatorAddress: string): Promise<DevScoreSummary> {
    void chain;
    const s = this.seeds.find((x) => x.creatorAddress === creatorAddress);
    const conduct = s?.devConduct ?? 50;
    return {
      creatorAddress,
      total: conduct,
      conduct,
      power: Math.min(100, conduct + 5),
      band: conduct >= 60 ? "ok_to_follow" : "stay_away",
      scored: true,
    };
  }

  async analyzeHolders(chain: Chain, address: string): Promise<HolderSummary> {
    void chain;
    const s = this.seedByAddress(address);
    const ok = s.holderOk ?? true;
    return {
      address,
      rating: ok ? "Normal" : "Not Recommended",
      top10FloatPct: s.top10HolderRate * 100,
      riskWalletPct: ok ? 8 : 40,
      recommended: ok,
      notes: ok ? ["mock: holders look fine"] : ["mock: concentrated / risk wallets"],
    };
  }

  async getQuote(req: QuoteRequest): Promise<QuoteResult> {
    const price = await this.getTokenPriceUsd("sol", req.outputToken);
    const inputHuman = Number(req.amountSmallestUnit) / 1e9; // assume SOL lamports for paper
    const usd = inputHuman * 150; // mock SOL = $150
    const slip = (this.opts.simulatedSlippagePct ?? 1.5) / 100;
    const outTokens = (usd / price) * (1 - slip);
    return {
      inputToken: req.inputToken,
      outputToken: req.outputToken,
      inputAmount: req.amountSmallestUnit,
      outputAmount: String(Math.floor(outTokens * 1e6)),
      minOutputAmount: String(Math.floor(outTokens * 1e6 * (1 - req.slippagePct / 100))),
      slippage: req.slippagePct,
      priceUsd: price,
    };
  }

  async swap(req: SwapRequest): Promise<SwapResult> {
    const quote = await this.getQuote(req);
    const orderId = randomUUID();
    const result: SwapResult = {
      orderId,
      hash: `mock-tx-${orderId.slice(0, 8)}`,
      status: "simulated",
      inputAmount: quote.inputAmount,
      outputAmount: quote.outputAmount,
      priceUsd: quote.priceUsd,
      simulated: true,
    };
    this.orders.set(orderId, result);
    return result;
  }

  async getOrderStatus(chain: Chain, orderId: string): Promise<SwapResult> {
    void chain;
    const o = this.orders.get(orderId);
    if (!o) {
      return {
        orderId,
        hash: "",
        status: "failed",
        inputAmount: "0",
        outputAmount: "0",
        priceUsd: 0,
        simulated: true,
      };
    }
    return o;
  }
}
