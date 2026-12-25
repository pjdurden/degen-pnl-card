/** A single normalized swap parsed from the chain: token against SOL, or token against token. */
export interface Swap {
  signature: string;
  /** unix seconds */
  ts: number;
  mint: string;
  symbol: string;
  /** net SOL received (+) or spent (-) in this swap, fees included */
  solDelta: number;
  /** token received (+, a buy) or sent (-, a sell) in this swap */
  tokenDelta: number;
  /** token given up for `mint` in a token<->token swap; `solDelta` is then just fees or change */
  from?: { mint: string; symbol: string; amount: number };
}

/** Per-token aggregated result. */
export interface TokenPnl {
  mint: string;
  symbol: string;
  realizedSol: number;
  unrealizedSol: number;
  totalSol: number;
  /** SOL cost of the position over its lifetime, less cost moved on to another token */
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
  /** sale proceeds of tokens with no recorded purchase; not part of any PnL figure */
  untrackedSol: number;
  /** fraction 0..1 of tokens with a known cost that ended net positive */
  winRate: number;
  tokensTraded: number;
  tradeCount: number;
  volumeSol: number;
  best: TokenPnl | null;
  worst: TokenPnl | null;
  /** true when figures come from the bundled sample wallet, not the chain */
  isDemo: boolean;
}
