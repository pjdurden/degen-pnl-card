import type { Swap } from "./types.ts";

const LAMPORTS = 1e9;
const SOL_MINT = "So11111111111111111111111111111111111111112";
const EPS = 1e-9;
const MAX_TXNS = 500; // bounds latency for the MVP
const MAX_REQUESTS = 20; // type-filtered pages can come back short or empty

/** Result of a swap fetch, including whether we hit the history cap. */
export interface SwapFetch {
  /** oldest first */
  swaps: Swap[];
  scannedTxns: number;
  /** successful swap transactions that could not be expressed as a trade */
  skipped: number;
  truncated: boolean;
}

interface RawAmount {
  tokenAmount: string;
  decimals: number;
}

interface TokenLeg {
  userAccount?: string;
  mint: string;
  rawTokenAmount?: RawAmount;
}

interface NativeLeg {
  account?: string;
  amount: string | number;
}

// Minimal shape of the bits of Helius' Enhanced Transaction we rely on.
export interface HeliusTx {
  signature: string;
  timestamp: number;
  fee?: number;
  feePayer?: string;
  transactionError?: unknown;
  accountData?: Array<{ account: string; nativeBalanceChange?: number; tokenBalanceChanges?: TokenLeg[] | null }>;
  events?: {
    swap?: {
      nativeInput?: NativeLeg | null;
      nativeOutput?: NativeLeg | null;
      tokenInputs?: TokenLeg[] | null;
      tokenOutputs?: TokenLeg[] | null;
    };
  };
}

function uiAmount(raw?: RawAmount): number {
  if (!raw) return 0;
  const n = Number(raw.tokenAmount);
  return Number.isFinite(n) ? n / 10 ** raw.decimals : 0;
}

function shortMint(mint: string): string {
  return mint.slice(0, 4).toUpperCase();
}

/** Net change in what the wallet owns: SOL (native + wrapped) and every other mint. */
interface Deltas {
  sol: number;
  tokens: Map<string, number>;
}

/**
 * Read the wallet's own balance changes. The lamports of a token account the
 * wallet owns count as its SOL: for wrapped SOL that is the balance itself, and
 * for other mints it is the refundable rent, which then nets out to zero. The
 * result already includes network fees and tips.
 */
function balanceDeltas(tx: HeliusTx, wallet: string): Deltas | null {
  const accounts = tx.accountData ?? [];
  if (!accounts.some((a) => a.account === wallet && typeof a.nativeBalanceChange === "number")) return null;
  let lamports = 0;
  const tokens = new Map<string, number>();
  for (const a of accounts) {
    const owned = (a.tokenBalanceChanges ?? []).filter((t) => t.userAccount === wallet);
    if (a.account === wallet || owned.length > 0) lamports += a.nativeBalanceChange ?? 0;
    for (const t of owned) {
      if (t.mint !== SOL_MINT) tokens.set(t.mint, (tokens.get(t.mint) ?? 0) + uiAmount(t.rawTokenAmount));
    }
  }
  return { sol: lamports / LAMPORTS, tokens };
}

/** Fallback for responses without account data: the legs of the swap event. */
function eventDeltas(tx: HeliusTx, wallet: string): Deltas | null {
  const ev = tx.events?.swap;
  if (!ev) return null;
  const mine = (owner?: string) => !owner || owner === wallet;
  const native = (leg?: NativeLeg | null) => (leg && mine(leg.account) ? Number(leg.amount) / LAMPORTS : 0);
  let sol = native(ev.nativeOutput) - native(ev.nativeInput);
  if (tx.feePayer === wallet) sol -= (tx.fee ?? 0) / LAMPORTS;
  const tokens = new Map<string, number>();
  const add = (legs: TokenLeg[] | null | undefined, sign: number) => {
    for (const t of legs ?? []) {
      if (!mine(t.userAccount)) continue;
      const amt = sign * uiAmount(t.rawTokenAmount);
      if (t.mint === SOL_MINT) sol += amt;
      else tokens.set(t.mint, (tokens.get(t.mint) ?? 0) + amt);
    }
  };
  add(ev.tokenOutputs, 1);
  add(ev.tokenInputs, -1);
  return { sol, tokens };
}

/**
 * Normalize one Helius transaction into a Swap from the wallet's POV.
 *
 * Works from net balance changes, so the hops of a routed swap cancel out,
 * wrapped SOL is SOL, and fees are part of the price. Returns null for failed
 * transactions and for anything that is not one token against SOL or against
 * one other token.
 */
export function parseSwap(tx: HeliusTx, wallet: string): Swap | null {
  if (tx.transactionError) return null; // rolled back: nothing changed hands
  const d = balanceDeltas(tx, wallet) ?? eventDeltas(tx, wallet);
  if (!d) return null;

  let legs = [...d.tokens].filter(([, amt]) => Math.abs(amt) > 0);
  if (legs.length > 1) {
    // Routing can leave dust of an intermediate token behind; the swap event
    // names the mints that were actually traded.
    const ev = tx.events?.swap;
    const named = new Set([...(ev?.tokenInputs ?? []), ...(ev?.tokenOutputs ?? [])].map((t) => t.mint));
    const traded = legs.filter(([mint]) => named.has(mint));
    if (traded.length > 0) legs = traded;
  }
  const bought = legs.filter(([, amt]) => amt > 0);
  const sold = legs.filter(([, amt]) => amt < 0);
  if (bought.length > 1 || sold.length > 1 || legs.length === 0) return null;

  const swap = (mint: string, tokenDelta: number): Swap => ({
    signature: tx.signature,
    ts: tx.timestamp,
    mint,
    symbol: shortMint(mint),
    solDelta: d.sol,
    tokenDelta,
  });

  if (bought.length === 1 && sold.length === 1) {
    const [fromMint, fromAmt] = sold[0];
    return { ...swap(...bought[0]), from: { mint: fromMint, symbol: shortMint(fromMint), amount: -fromAmt } };
  }

  // One token leg: it is a trade only if SOL moved beyond the network fee.
  const solBeforeFee = d.sol + (tx.feePayer === wallet ? (tx.fee ?? 0) / LAMPORTS : 0);
  if (Math.abs(solBeforeFee) < EPS) return null;
  if (bought.length === 1) return solBeforeFee < 0 ? swap(...bought[0]) : null;
  // A sale can net negative when tips exceed the proceeds, but without a swap
  // event tokens leaving for no SOL is a transfer, not a sale.
  return solBeforeFee > 0 || tx.events?.swap ? swap(...sold[0]) : null;
}

/** Signature to resume from when a page of the type filter had no matches. */
function continuation(body: string): string | undefined {
  return /before-signature`? parameter set to ([1-9A-HJ-NP-Za-km-z]+)/.exec(body)?.[1];
}

/**
 * Fetch and parse a wallet's swap history from Helius' Enhanced Transactions
 * API. Read-only; the key never leaves the browser.
 *
 * With a type filter Helius returns short pages (it stops after ~50 matches) and
 * answers an empty search window with an error naming the signature to continue
 * from, so neither means the history is finished.
 * https://www.helius.dev/docs/enhanced-transactions/transaction-history
 */
export async function fetchSwaps(wallet: string, apiKey: string): Promise<SwapFetch> {
  const seen = new Set<string>();
  const swaps: Swap[] = [];
  let skipped = 0;
  let before: string | undefined;
  let truncated = true; // until we reach the end of the history

  for (let req = 0; req < MAX_REQUESTS && seen.size < MAX_TXNS; req++) {
    const url = new URL(`https://api.helius.xyz/v0/addresses/${wallet}/transactions`);
    url.searchParams.set("api-key", apiKey);
    url.searchParams.set("type", "SWAP");
    url.searchParams.set("limit", "100");
    if (before) url.searchParams.set("before-signature", before);

    const res = await fetch(url.toString());
    const body = await res.text();
    const next = continuation(body);
    if (next && next !== before && body.includes("Failed to find events")) {
      before = next;
      continue;
    }
    if (!res.ok) throw new Error(`Helius ${res.status}: ${body.slice(0, 200) || res.statusText}`);

    const batch = JSON.parse(body) as HeliusTx[];
    const fresh = Array.isArray(batch) ? batch.filter((tx) => !seen.has(tx.signature)) : [];
    if (fresh.length === 0) {
      truncated = false;
      break;
    }
    for (const tx of fresh) {
      seen.add(tx.signature);
      const s = parseSwap(tx, wallet);
      if (s) swaps.push(s);
      else if (!tx.transactionError) skipped++;
    }
    before = fresh[fresh.length - 1].signature;
  }

  // Newest first on the wire. Several swaps can share a second, so the order has
  // to be restored here: a sort by timestamp alone would replay them backwards.
  swaps.reverse();
  return { swaps, scannedTxns: seen.size, skipped, truncated };
}
