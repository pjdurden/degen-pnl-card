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
  const state = new Map<
    string,
    { symbol: string; holding: number; costPool: number; invested: number; realized: number; trades: number }
  >();

  for (const s of ordered) {
    let st = state.get(s.mint);
    if (!st) {
      st = { symbol: s.symbol, holding: 0, costPool: 0, invested: 0, realized: 0, trades: 0 };
      state.set(s.mint, st);
    }
    st.trades += 1;

    if (s.tokenDelta > DUST) {
      // buy: spent SOL (solDelta negative), received tokens
      const spent = Math.max(0, -s.solDelta);
      st.holding += s.tokenDelta;
      st.costPool += spent;
      st.invested += spent;
    } else if (s.tokenDelta < -DUST) {
      // sell: received SOL, sent tokens
      const sold = Math.min(-s.tokenDelta, st.holding);
      const avgCost = st.holding > DUST ? st.costPool / st.holding : 0;
      const costOfSold = avgCost * sold;
      const received = Math.max(0, s.solDelta);
      st.realized += received - costOfSold;
      st.holding -= sold;
      st.costPool -= costOfSold;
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
  const winners = tokens.filter((t) => t.totalSol > 0).length;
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
    winRate: tokens.length ? winners / tokens.length : 0,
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
