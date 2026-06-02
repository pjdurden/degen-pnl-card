import { DEMO_PRICE_SOL, DEMO_SOL_USD, DEMO_SWAPS, DEMO_WALLET } from "./demo.ts";
import { fetchSwaps } from "./helius.ts";
import { computePnl } from "./pnl.ts";
import { getPricesSol, getSolUsd } from "./prices.ts";
import type { PnlReport } from "./types.ts";

export interface GenerateResult {
  report: PnlReport;
  note?: string;
}

/** Build the demo report from bundled data — no network, always works. */
export function demoReport(now: number): GenerateResult {
  const report = computePnl(DEMO_SWAPS, {
    wallet: DEMO_WALLET,
    solUsdPrice: DEMO_SOL_USD,
    currentPriceSol: DEMO_PRICE_SOL,
    now,
    isDemo: true,
  });
  return { report, note: "Sample wallet — paste your own + a Helius key for real on-chain data." };
}

/**
 * Generate a report for a real wallet using a Helius key. Live prices come
 * from Jupiter. Throws on fetch/parse failure so the UI can surface it.
 */
export async function liveReport(wallet: string, apiKey: string, now: number): Promise<GenerateResult> {
  const { swaps, scannedTxns, truncated } = await fetchSwaps(wallet, apiKey);
  if (swaps.length === 0) {
    return {
      report: computePnl([], { wallet, solUsdPrice: await getSolUsd(), currentPriceSol: {}, now }),
      note: `No SOL-quoted swaps found in the last ${scannedTxns} transactions.`,
    };
  }

  const mints = [...new Set(swaps.map((s) => s.mint))];
  const [solUsd, prices] = await Promise.all([getSolUsd(), getPricesSol(mints)]);
  const report = computePnl(swaps, { wallet, solUsdPrice: solUsd, currentPriceSol: prices, now });

  const note = truncated
    ? `Scanned the most recent ${scannedTxns} swap transactions (page cap reached — older history not included).`
    : undefined;
  return { report, note };
}
