import { DEMO_PRICE_SOL, DEMO_SOL_USD, DEMO_SWAPS, DEMO_WALLET } from "./demo.ts";
import { fetchSwaps } from "./helius.ts";
import { computePnl } from "./pnl.ts";
import { getPrices } from "./prices.ts";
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
  const { swaps, scannedTxns, skipped, truncated } = await fetchSwaps(wallet, apiKey);
  if (swaps.length === 0) {
    return {
      report: computePnl([], { wallet, solUsdPrice: (await getPrices([])).solUsd, currentPriceSol: {}, now }),
      note: `No swaps found in the last ${scannedTxns} transactions.`,
    };
  }

  const mints = [...new Set(swaps.map((s) => s.mint))];
  const { solUsd, tokenSol } = await getPrices(mints);
  const report = computePnl(swaps, { wallet, solUsdPrice: solUsd, currentPriceSol: tokenSol, now });

  const notes: string[] = [];
  if (truncated) {
    notes.push(`Scanned the most recent ${scannedTxns} swap transactions (history cap reached, older trades not included).`);
  }
  if (report.untrackedSol > 0.005) {
    notes.push(
      `${report.untrackedSol.toFixed(2)} SOL of sales are left out: those tokens were transferred in or bought before the scanned history, so their cost is unknown.`,
    );
  }
  if (skipped > 0) notes.push(`${skipped} swap transactions could not be read as a trade and were skipped.`);
  return { report, note: notes.length ? notes.join(" ") : undefined };
}
