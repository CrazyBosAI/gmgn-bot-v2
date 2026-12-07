export type Chain = "sol" | "bsc" | "base" | "eth";

export type TradeSide = "buy" | "sell";

export type OrderStatus =
  | "pending"
  | "processed"
  | "confirmed"
  | "failed"
  | "expired"
  | "simulated";

export interface TrackTrade {
  transactionHash: string;
  maker: string;
  side: TradeSide;
  baseAddress: string;
  symbol: string;
  amountUsd: number;
  tokenAmount: number;
  priceUsd: number;
  /** kol/smartmoney: 0 = open/add, 1 = close/reduce */
  isOpenOrClose: number;
  timestamp: number;
  tags: string[];
  source: "smartmoney" | "kol" | "follow-wallet";
}

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  holderCount: number;
  top10HolderRate: number;
  smartWallets: number;
  renownedWallets: number;
  creatorAddress?: string;
}

export interface TokenSecurity {
  address: string;
  isHoneypot: boolean | null;
  rugRatio: number | null;
  renouncedMint: boolean | null;
  renouncedFreeze: boolean | null;
  top10HolderRate: number | null;
  creatorTokenStatus: string | null;
  isWashTrading: boolean | null;
  buyTax: number | null;
  sellTax: number | null;
}

export interface ContractDdSummary {
  address: string;
  score: number;
  band: string;
  hardStop: boolean;
  reasons: string[];
}

export interface DevScoreSummary {
  creatorAddress: string;
  total: number;
  conduct: number;
  power: number;
  band: string;
  scored: boolean;
}

export interface HolderSummary {
  address: string;
  rating: string;
  top10FloatPct: number | null;
  riskWalletPct: number | null;
  recommended: boolean;
  notes: string[];
}

export interface QuoteRequest {
  chain: Chain;
  from: string;
  inputToken: string;
  outputToken: string;
  amountSmallestUnit: string;
  slippagePct: number;
}

export interface QuoteResult {
  inputToken: string;
  outputToken: string;
  inputAmount: string;
  outputAmount: string;
  minOutputAmount: string;
  slippage: number;
  priceUsd: number;
}

export interface SwapRequest extends QuoteRequest {
  antiMev?: boolean;
  percent?: number;
}

export interface SwapResult {
  orderId: string;
  hash: string;
  status: OrderStatus;
  inputAmount: string;
  outputAmount: string;
  priceUsd: number;
  simulated: boolean;
}

export interface Position {
  id: string;
  tokenAddress: string;
  symbol: string;
  side: "long";
  entryPriceUsd: number;
  sizeUsd: number;
  tokenAmount: number;
  openedAt: number;
  takeProfitPrice: number;
  stopLossPrice: number;
  status: "open" | "closed";
  exitPriceUsd?: number;
  exitReason?: string;
  closedAt?: number;
  pnlUsd?: number;
}

export interface Signal {
  tokenAddress: string;
  symbol: string;
  side: TradeSide;
  conviction: "weak" | "medium" | "strong" | "very_strong";
  reason: string;
  priceUsd: number;
  smartMoneyBuys: number;
  kolBuys: number;
  clusterWindowSec: number;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export type IntentAction = "enter" | "exit" | "hold";

export interface TradeIntent {
  action: IntentAction;
  signal: Signal;
  sizeUsd?: number;
  positionId?: string;
  reason: string;
}
