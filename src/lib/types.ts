/** A single normalized SOL<->token swap parsed from the chain. */
export interface Swap {
  signature: string;
  /** unix seconds */
  ts: number;
  mint: string;
  symbol: string;
  /** SOL received (+) or spent (-) in this swap */
  solDelta: number;
  /** token received (+, a buy) or sent (-, a sell) in this swap */
  tokenDelta: number;
}

/** Per-token aggregated result. */
export interface TokenPnl {
  mint: string;
  symbol: string;
  realizedSol: number;
  unrealizedSol: number;
  totalSol: number;
  /** SOL spent acquiring the position over its lifetime */
  investedSol: number;
  /** tokens still held at the end of the window */
  remaining: number;
  /** total PnL as a multiple of invested capital, e.g. 2.5 = 2.5x net */
  multiple: number;
  trades: number;
}

/** Everything the card needs to render. */
export interface PnlReport {
  wallet: string;
  generatedAt: number;
  /** unix seconds of first observed trade */
  since: number;
  realizedSol: number;
  unrealizedSol: number;
  totalSol: number;
  realizedUsd: number;
  unrealizedUsd: number;
  totalUsd: number;
  solUsdPrice: number;
  /** fraction 0..1 of traded tokens that ended net positive */
  winRate: number;
  tokensTraded: number;
  tradeCount: number;
  volumeSol: number;
  best: TokenPnl | null;
  worst: TokenPnl | null;
  /** true when figures come from the bundled sample wallet, not the chain */
  isDemo: boolean;
}
