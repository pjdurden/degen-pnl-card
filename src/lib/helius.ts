import type { Swap } from "./types.ts";

const LAMPORTS = 1e9;
const MAX_PAGES = 5; // 100 txns/page — bounds latency for the MVP

/** Result of a swap fetch, including whether we hit the page cap. */
export interface SwapFetch {
  swaps: Swap[];
  scannedTxns: number;
  truncated: boolean;
}

// Minimal shape of the bits of Helius' Enhanced Transaction we rely on.
interface HeliusTx {
  signature: string;
  timestamp: number;
  events?: {
    swap?: {
      nativeInput?: { amount: string | number } | null;
      nativeOutput?: { amount: string | number } | null;
      tokenInputs?: Array<{ mint: string; rawTokenAmount?: { tokenAmount: string; decimals: number } }>;
      tokenOutputs?: Array<{ mint: string; rawTokenAmount?: { tokenAmount: string; decimals: number } }>;
    };
  };
}

function uiAmount(raw?: { tokenAmount: string; decimals: number }): number {
  if (!raw) return 0;
  const n = Number(raw.tokenAmount);
  return Number.isFinite(n) ? n / 10 ** raw.decimals : 0;
}

function shortMint(mint: string): string {
  return mint.slice(0, 4).toUpperCase();
}

/**
 * Parse one Helius swap event into a normalized Swap from the wallet's POV.
 * Picks the single largest token leg as "the" token of the swap (meme swaps
 * are token<->SOL, so this is the meme coin). Returns null for non-meme or
 * unparseable swaps (e.g. token<->token with no native leg).
 */
export function parseSwap(tx: HeliusTx): Swap | null {
  const ev = tx.events?.swap;
  if (!ev) return null;

  const solIn = Number(ev.nativeInput?.amount ?? 0) / LAMPORTS; // SOL the user spent
  const solOut = Number(ev.nativeOutput?.amount ?? 0) / LAMPORTS; // SOL the user got
  const solDelta = solOut - solIn;
  if (Math.abs(solDelta) < 1e-9) return null; // no SOL leg -> not a SOL-quoted meme trade

  // token the user received (buy) vs sent (sell): take the biggest leg
  const received = (ev.tokenOutputs ?? []).map((t) => ({ mint: t.mint, amt: uiAmount(t.rawTokenAmount) }));
  const sent = (ev.tokenInputs ?? []).map((t) => ({ mint: t.mint, amt: uiAmount(t.rawTokenAmount) }));
  const all = [
    ...received.map((r) => ({ mint: r.mint, delta: r.amt })),
    ...sent.map((s) => ({ mint: s.mint, delta: -s.amt })),
  ].filter((x) => Math.abs(x.delta) > 0);
  if (all.length === 0) return null;

  const main = all.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
  return {
    signature: tx.signature,
    ts: tx.timestamp,
    mint: main.mint,
    symbol: shortMint(main.mint),
    solDelta,
    tokenDelta: main.delta,
  };
}

/**
 * Fetch and parse a wallet's swap history from Helius' Enhanced Transactions
 * API. Read-only; the key never leaves the browser. Paginates up to MAX_PAGES.
 */
export async function fetchSwaps(wallet: string, apiKey: string): Promise<SwapFetch> {
  const swaps: Swap[] = [];
  let before: string | undefined;
  let scanned = 0;
  let page = 0;
  let truncated = false;

  for (; page < MAX_PAGES; page++) {
    const url = new URL(`https://api.helius.xyz/v0/addresses/${wallet}/transactions`);
    url.searchParams.set("api-key", apiKey);
    url.searchParams.set("type", "SWAP");
    url.searchParams.set("limit", "100");
    if (before) url.searchParams.set("before", before);

    const res = await fetch(url.toString());
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Helius ${res.status}: ${body.slice(0, 200) || res.statusText}`);
    }
    const batch = (await res.json()) as HeliusTx[];
    if (!Array.isArray(batch) || batch.length === 0) break;

    scanned += batch.length;
    for (const tx of batch) {
      const s = parseSwap(tx);
      if (s) swaps.push(s);
    }
    before = batch[batch.length - 1]?.signature;
    if (batch.length < 100) break;
    if (page === MAX_PAGES - 1) truncated = true;
  }

  return { swaps, scannedTxns: scanned, truncated };
}
