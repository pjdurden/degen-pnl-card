import { describe, expect, it } from "vitest";
import { computePnl } from "./pnl.ts";
import { parseSwap } from "./helius.ts";
import type { Swap } from "./types.ts";

const base = { now: 1_700_000_000, solUsdPrice: 100 };

describe("computePnl", () => {
  it("realizes profit on a clean round-trip", () => {
    const swaps: Swap[] = [
      { signature: "a", ts: 1, mint: "M", symbol: "M", solDelta: -1, tokenDelta: 100 },
      { signature: "b", ts: 2, mint: "M", symbol: "M", solDelta: 3, tokenDelta: -100 },
    ];
    const r = computePnl(swaps, { ...base, wallet: "w", currentPriceSol: {} });
    expect(r.realizedSol).toBeCloseTo(2);
    expect(r.unrealizedSol).toBeCloseTo(0);
    expect(r.totalUsd).toBeCloseTo(200);
    expect(r.winRate).toBe(1);
    expect(r.best?.multiple).toBeCloseTo(2); // 2 SOL profit / 1 SOL invested
  });

  it("marks unsold holdings to current price", () => {
    const swaps: Swap[] = [{ signature: "a", ts: 1, mint: "M", symbol: "M", solDelta: -1, tokenDelta: 100 }];
    const r = computePnl(swaps, { ...base, wallet: "w", currentPriceSol: { M: 0.05 } });
    // 100 tokens * 0.05 = 5 SOL value, cost 1 SOL -> +4 unrealized
    expect(r.unrealizedSol).toBeCloseTo(4);
    expect(r.realizedSol).toBeCloseTo(0);
  });

  it("uses average cost on partial exits", () => {
    const swaps: Swap[] = [
      { signature: "a", ts: 1, mint: "M", symbol: "M", solDelta: -2, tokenDelta: 200 }, // avg 0.01/token
      { signature: "b", ts: 2, mint: "M", symbol: "M", solDelta: 3, tokenDelta: -100 }, // sell half
    ];
    const r = computePnl(swaps, { ...base, wallet: "w", currentPriceSol: { M: 0 } });
    // sold 100 @ cost 1 SOL, received 3 -> realized +2; 100 left, marked to 0 -> -1 unrealized
    expect(r.realizedSol).toBeCloseTo(2);
    expect(r.unrealizedSol).toBeCloseTo(-1);
    expect(r.totalSol).toBeCloseTo(1);
  });

  it("treats a never-sold worthless bag as a loss", () => {
    const swaps: Swap[] = [{ signature: "a", ts: 1, mint: "R", symbol: "R", solDelta: -1, tokenDelta: 999 }];
    const r = computePnl(swaps, { ...base, wallet: "w", currentPriceSol: {} });
    expect(r.totalSol).toBeCloseTo(-1);
    expect(r.winRate).toBe(0);
  });

  it("handles an empty wallet", () => {
    const r = computePnl([], { ...base, wallet: "w", currentPriceSol: {} });
    expect(r.totalSol).toBe(0);
    expect(r.winRate).toBe(0);
    expect(r.best).toBeNull();
  });
});

describe("parseSwap", () => {
  it("parses a buy (SOL -> token) from the wallet POV", () => {
    const s = parseSwap({
      signature: "sig1",
      timestamp: 1000,
      events: {
        swap: {
          nativeInput: { amount: 1_000_000_000 }, // 1 SOL spent
          tokenOutputs: [{ mint: "MEME", rawTokenAmount: { tokenAmount: "5000000", decimals: 6 } }],
        },
      },
    }, "w");
    expect(s).not.toBeNull();
    expect(s!.solDelta).toBeCloseTo(-1);
    expect(s!.tokenDelta).toBeCloseTo(5);
    expect(s!.mint).toBe("MEME");
  });

  it("parses a sell (token -> SOL)", () => {
    const s = parseSwap({
      signature: "sig2",
      timestamp: 1000,
      events: {
        swap: {
          nativeOutput: { amount: 2_500_000_000 }, // 2.5 SOL received
          tokenInputs: [{ mint: "MEME", rawTokenAmount: { tokenAmount: "5000000", decimals: 6 } }],
        },
      },
    }, "w");
    expect(s!.solDelta).toBeCloseTo(2.5);
    expect(s!.tokenDelta).toBeCloseTo(-5);
  });

  it("ignores swaps with no SOL leg", () => {
    const s = parseSwap({
      signature: "sig3",
      timestamp: 1000,
      events: { swap: { tokenInputs: [{ mint: "A", rawTokenAmount: { tokenAmount: "1", decimals: 0 } }] } },
    }, "w");
    expect(s).toBeNull();
  });
});
