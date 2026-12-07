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

/**
 * Abstract GMGN surface used by strategies and the bot engine.
 * Backed by either MockGmgnClient (paper) or RealGmgnClient (gmgn-cli).
 *
 * Auth model (from GMGN skills):
 * - Read-only tracks/token/market: GMGN_API_KEY (exist auth)
 * - Swaps / order strategy / follow-wallet: GMGN_API_KEY + GMGN_PRIVATE_KEY (signed auth)
 * Credentials must never be logged or passed on argv — CLI reads ~/.config/gmgn/.env
 */
export interface GmgnClient {
  readonly kind: "mock" | "real";

  /** track smartmoney / kol buy feed */
  getSmartMoneyTrades(chain: Chain, limit: number): Promise<TrackTrade[]>;
  getKolTrades(chain: Chain, limit: number): Promise<TrackTrade[]>;

  getTokenInfo(chain: Chain, address: string): Promise<TokenInfo>;
  getTokenSecurity(chain: Chain, address: string): Promise<TokenSecurity>;
  getTokenPriceUsd(chain: Chain, address: string): Promise<number>;

  /** Lightweight stand-ins for gmgn-contract-dd / gmgn-dev-score / gmgn-holder-analysis */
  scoreContract(chain: Chain, address: string): Promise<ContractDdSummary>;
  scoreDev(chain: Chain, creatorAddress: string): Promise<DevScoreSummary>;
  analyzeHolders(chain: Chain, address: string): Promise<HolderSummary>;

  getQuote(req: QuoteRequest): Promise<QuoteResult>;
  swap(req: SwapRequest): Promise<SwapResult>;
  getOrderStatus(chain: Chain, orderId: string): Promise<SwapResult>;
}
