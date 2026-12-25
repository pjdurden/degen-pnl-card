import type { PnlReport, Swap, TokenPnl } from "./types.ts";

const DUST = 1e-9;

/**
 * Compute a PnL report from a list of normalized swaps.
 *
 * Cost basis is average-cost in SOL terms: each buy adds SOL spent to the
 * position's cost pool; each sell realizes (SOL received) minus the average
 * cost of the tokens sold. Tokens still held at the end are marked to the
 * supplied current price to produce unrealized PnL.
 *
 * A token<->token swap realizes nothing: the cost of the tokens given up moves
 * to the tokens received. Tokens sold beyond what was seen being bought
 * (transferred in, or bought before the history starts) have no known cost, so
 * their share of the proceeds is reported as `untrackedSol`, not as profit.
 *
 * Pure and deterministic — `now` and prices are injected so it can be tested.
 */
export function computePnl(
  swaps: Swap[],
  opts: {
    wallet: string;
    solUsdPrice: number;
    /** current price in SOL per token, keyed by mint; missing => valued at 0 */
    currentPriceSol: Record<string, number>;
    now: number;
    isDemo?: boolean;
  },
): PnlReport {
  const ordered = [...swaps].sort((a, b) => a.ts - b.ts);

  // per-mint running state
  interface Position {
    symbol: string;
    holding: number;
    costPool: number;
    invested: number;
    realized: number;
    trades: number;
  }
  const state = new Map<string, Position>();
  const position = (mint: string, symbol: string): Position => {
    let st = state.get(mint);
    if (!st) {
      st = { symbol, holding: 0, costPool: 0, invested: 0, realized: 0, trades: 0 };
      state.set(mint, st);
    }
    return st;
  };
  /** Take up to `qty` tokens out at average cost; `covered` is the share we had a cost for. */
  const remove = (st: Position, qty: number): { cost: number; covered: number } => {
    const taken = Math.min(qty, st.holding);
    const cost = st.holding > DUST ? (st.costPool / st.holding) * taken : 0;
    st.holding -= taken;
    st.costPool -= cost;
    return { cost, covered: qty > 0 ? taken / qty : 0 };
  };
  let untrackedSol = 0;

  for (const s of ordered) {
    const st = position(s.mint, s.symbol);
    st.trades += 1;

    if (s.from) {
      const src = position(s.from.mint, s.from.symbol);
      src.trades += 1;
      const { cost: moved, covered } = remove(src, s.from.amount);
      src.invested -= moved;
      // SOL paid alongside adds to the cost; SOL received pays some of it back
      const cost = moved - s.solDelta * covered;
      st.realized += Math.max(0, -cost);
      st.holding += s.tokenDelta * covered;
      st.costPool += Math.max(0, cost);
      st.invested += Math.max(0, cost);
      untrackedSol += Math.max(0, s.solDelta) * (1 - covered);
    } else if (s.tokenDelta > DUST) {
      // buy: spent SOL (solDelta negative), received tokens
      const spent = Math.max(0, -s.solDelta);
      st.holding += s.tokenDelta;
      st.costPool += spent;
      st.invested += spent;
    } else if (s.tokenDelta < -DUST) {
      // sell: received SOL, sent tokens
      const { cost, covered } = remove(st, -s.tokenDelta);
      st.realized += s.solDelta * covered - cost;
      untrackedSol += s.solDelta * (1 - covered);
    }
  }

  const tokens: TokenPnl[] = [];
  for (const [mint, st] of state) {
    const price = opts.currentPriceSol[mint] ?? 0;
    const unrealized = st.holding > DUST ? st.holding * price - st.costPool : 0;
    const total = st.realized + unrealized;
    tokens.push({
      mint,
      symbol: st.symbol,
      realizedSol: st.realized,
      unrealizedSol: unrealized,
      totalSol: total,
      investedSol: st.invested,
      remaining: st.holding,
      multiple: st.invested > DUST ? total / st.invested : 0,
      trades: st.trades,
    });
  }

  const realizedSol = sum(tokens.map((t) => t.realizedSol));
  const unrealizedSol = sum(tokens.map((t) => t.unrealizedSol));
  const totalSol = realizedSol + unrealizedSol;
  // tokens that never had a known cost can be neither a win nor a loss
  const decided = tokens.filter((t) => t.investedSol > DUST || Math.abs(t.realizedSol) > DUST);
  const winners = decided.filter((t) => t.totalSol > 0).length;
  const sorted = [...tokens].sort((a, b) => b.totalSol - a.totalSol);
  const volumeSol = sum(ordered.map((s) => Math.abs(s.solDelta)));
  const p = opts.solUsdPrice;

  return {
    wallet: opts.wallet,
    generatedAt: opts.now,
    since: ordered.length ? ordered[0].ts : opts.now,
    realizedSol,
    unrealizedSol,
    totalSol,
    realizedUsd: realizedSol * p,
    unrealizedUsd: unrealizedSol * p,
    totalUsd: totalSol * p,
    solUsdPrice: p,
    untrackedSol,
    winRate: decided.length ? winners / decided.length : 0,
    tokensTraded: tokens.length,
    tradeCount: ordered.length,
    volumeSol,
    best: sorted.length ? sorted[0] : null,
    worst: sorted.length ? sorted[sorted.length - 1] : null,
    isDemo: opts.isDemo ?? false,
  };
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
