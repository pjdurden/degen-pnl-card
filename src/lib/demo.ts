import type { Swap } from "./types.ts";

/**
 * A bundled sample wallet so the app is fully usable with zero setup.
 * Numbers are hand-crafted to exercise wins, losses, partial exits and a rug.
 * Timestamps are fixed (not "now"-relative) to keep demo output deterministic.
 */

const T0 = 1_735_689_600; // 2025-01-01T00:00:00Z
const DAY = 86_400;

export const DEMO_WALLET = "DegenDemo1111111111111111111111111111111111";

export const DEMO_SWAPS: Swap[] = [
  // POPCAT — 1 SOL in, exits for 4.2 SOL. The carry.
  { signature: "demo-popcat-buy", ts: T0 + 1 * DAY, mint: "POPCATmint", symbol: "POPCAT", solDelta: -1.0, tokenDelta: 1_000_000 },
  { signature: "demo-popcat-sell", ts: T0 + 9 * DAY, mint: "POPCATmint", symbol: "POPCAT", solDelta: 4.2, tokenDelta: -1_000_000 },

  // BONK — clean 3x flip.
  { signature: "demo-bonk-buy", ts: T0 + 2 * DAY, mint: "BONKmint", symbol: "BONK", solDelta: -0.5, tokenDelta: 50_000_000 },
  { signature: "demo-bonk-sell", ts: T0 + 4 * DAY, mint: "BONKmint", symbol: "BONK", solDelta: 1.5, tokenDelta: -50_000_000 },

  // WIF — 2 SOL in, took 1.2 SOL off the table, still bagholding half.
  { signature: "demo-wif-buy", ts: T0 + 3 * DAY, mint: "WIFmint", symbol: "WIF", solDelta: -2.0, tokenDelta: 4_000 },
  { signature: "demo-wif-sell", ts: T0 + 12 * DAY, mint: "WIFmint", symbol: "WIF", solDelta: 1.2, tokenDelta: -2_000 },

  // PEPESOL — sold at a loss.
  { signature: "demo-pepe-buy", ts: T0 + 5 * DAY, mint: "PEPEmint", symbol: "PEPE", solDelta: -0.8, tokenDelta: 10_000 },
  { signature: "demo-pepe-sell", ts: T0 + 6 * DAY, mint: "PEPEmint", symbol: "PEPE", solDelta: 0.3, tokenDelta: -10_000 },

  // RUGME — bought the top, never exited, now worthless.
  { signature: "demo-rug-buy", ts: T0 + 7 * DAY, mint: "RUGmint", symbol: "RUGME", solDelta: -1.0, tokenDelta: 9_999_999 },
];

/** current price in SOL per token for the remaining demo holdings */
export const DEMO_PRICE_SOL: Record<string, number> = {
  WIFmint: 0.00075, // 2,000 WIF left -> ~1.5 SOL, so WIF nets out a winner
  RUGmint: 0, // rugged
};

export const DEMO_SOL_USD = 152.4;
