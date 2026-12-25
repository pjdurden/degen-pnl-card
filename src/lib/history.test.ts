import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSwaps, parseSwap, type HeliusTx } from "./helius.ts";
import { computePnl } from "./pnl.ts";
import { getPrices } from "./prices.ts";
import type { Swap } from "./types.ts";

const W = "wallet";
const WSOL = "So11111111111111111111111111111111111111112";
const RENT = 2_039_280; // lamports locked in a token account
const FEE = 5_000;

const raw = (n: number, decimals = 6) => ({ tokenAmount: String(Math.round(n * 10 ** decimals)), decimals });

/** A transaction as Helius reports it: lamport and token changes per account. */
function tx(
  signature: string,
  timestamp: number,
  walletLamports: number,
  tokenAccounts: Array<{ mint: string; delta: number; lamports?: number; owner?: string }>,
  extra: Partial<HeliusTx> = {},
): HeliusTx {
  return {
    signature,
    timestamp,
    fee: FEE,
    feePayer: W,
    transactionError: null,
    accountData: [
      { account: W, nativeBalanceChange: walletLamports, tokenBalanceChanges: [] },
      ...tokenAccounts.map((t, i) => ({
        account: `${t.owner ?? W}-${t.mint}-${i}`,
        nativeBalanceChange: t.lamports ?? 0,
        tokenBalanceChanges: [
          { userAccount: t.owner ?? W, mint: t.mint, rawTokenAmount: raw(t.delta, t.mint === WSOL ? 9 : 6) },
        ],
      })),
    ],
    events: { swap: { tokenInputs: [], tokenOutputs: [] } },
    ...extra,
  };
}

const pnl = (swaps: Array<Swap | null>, prices: Record<string, number> = {}) =>
  computePnl(
    swaps.filter((s): s is Swap => s !== null),
    { wallet: W, solUsdPrice: 100, currentPriceSol: prices, now: 0 },
  );

const swap = (ts: number, mint: string, solDelta: number, tokenDelta: number, from?: Swap["from"]): Swap => ({
  signature: `${mint}${ts}`,
  ts,
  mint,
  symbol: mint,
  solDelta,
  tokenDelta,
  ...(from && { from }),
});

describe("parseSwap on constructed transactions", () => {
  it("counts network fees and tips, but not refundable rent", () => {
    // 1 SOL into the pool, 0.001 tip, fee, and rent for a new token account
    const buy = parseSwap(tx("b", 1, -1e9 - 1e6 - FEE - RENT, [{ mint: "M", delta: 100, lamports: RENT }]), W)!;
    expect(buy.solDelta).toBeCloseTo(-1.001005, 9);
    // 2 SOL out, fee, account closed and its rent returned
    const sell = parseSwap(tx("s", 2, 2e9 - FEE + RENT, [{ mint: "M", delta: -100, lamports: -RENT }]), W)!;
    expect(sell.solDelta).toBeCloseTo(1.999995, 9);
    expect(pnl([buy, sell]).realizedSol).toBeCloseTo(0.99899, 9);
  });

  it("treats wrapped SOL as SOL", () => {
    // paid from an existing wSOL account: the wallet itself only pays the fee
    const s = parseSwap(
      tx("b", 1, -FEE, [
        { mint: WSOL, delta: -2, lamports: -2e9 },
        { mint: "M", delta: 50 },
      ]),
      W,
    )!;
    expect(s).toMatchObject({ mint: "M", tokenDelta: 50 });
    expect(s.solDelta).toBeCloseTo(-2.000005, 9);
  });

  it("treats wrapped SOL as SOL when only the swap event is available", () => {
    const s = parseSwap(
      {
        signature: "b",
        timestamp: 1,
        events: {
          swap: {
            tokenInputs: [{ mint: WSOL, rawTokenAmount: raw(2, 9) }],
            tokenOutputs: [{ mint: "M", rawTokenAmount: raw(50) }],
          },
        },
      },
      W,
    )!;
    expect(s).toMatchObject({ mint: "M", solDelta: -2, tokenDelta: 50 });
  });

  it("nets out the hops of a routed swap, ignoring intermediate dust", () => {
    // SOL -> USDC -> MEME, leaving far more units of USDC dust than MEME bought
    const s = parseSwap(
      tx("b", 1, -1e9 - FEE, [
        { mint: "USDC", delta: 3 },
        { mint: "MEME", delta: 2 },
      ], {
        events: {
          swap: { nativeInput: { account: W, amount: "1000000000" }, tokenOutputs: [{ mint: "MEME", rawTokenAmount: raw(2) }] },
        },
      }),
      W,
    )!;
    expect(s).toMatchObject({ mint: "MEME", tokenDelta: 2 });
    expect(s.from).toBeUndefined();
  });

  it("ignores failed transactions even if a swap event is attached", () => {
    const failed = tx("f", 1, -FEE, [], {
      transactionError: { InstructionError: [3, { Custom: 6001 }] },
      events: {
        swap: { nativeInput: { account: W, amount: "5000000000" }, tokenOutputs: [{ mint: "M", rawTokenAmount: raw(10) }] },
      },
    });
    expect(parseSwap(failed, W)).toBeNull();
  });

  it("does not book someone else's swap to this wallet", () => {
    const other = tx("o", 1, 0, [{ mint: "M", delta: 10, owner: "someone" }], {
      feePayer: "someone",
      events: {
        swap: { nativeInput: { account: "someone", amount: "1000000000" }, tokenOutputs: [{ userAccount: "someone", mint: "M", rawTokenAmount: raw(10) }] },
      },
    });
    expect(parseSwap(other, W)).toBeNull();
  });

  it("does not turn tokens received for only a fee into a near-free buy", () => {
    expect(parseSwap(tx("t", 1, -FEE, [{ mint: "M", delta: 1000 }]), W)).toBeNull();
  });

  it("reads a token to token swap as such, not as a buy costing the network fee", () => {
    const s = parseSwap(tx("x", 1, -FEE, [{ mint: "A", delta: -10 }, { mint: "B", delta: 500 }]), W)!;
    expect(s).toMatchObject({ mint: "B", tokenDelta: 500, from: { mint: "A", amount: 10 } });
  });
});

describe("cost basis on constructed histories", () => {
  it("averages cost across several buys and partial sells", () => {
    const r = pnl(
      [
        swap(1, "M", -1, 100),
        swap(2, "M", -3, 100), // 200 held at 0.02
        swap(3, "M", 2, -50), // cost 1 -> +1
        swap(4, "M", -1.5, 50), // 200 held, cost 4.5
        swap(5, "M", 6, -100), // cost 2.25 -> +3.75
      ],
      { M: 0.03 },
    );
    expect(r.realizedSol).toBeCloseTo(4.75);
    expect(r.unrealizedSol).toBeCloseTo(100 * 0.03 - 2.25);
  });

  it("does not report transferred-in tokens as profit", () => {
    // bought 100 for 1 SOL, received another 300 by transfer, sold all 400 for 8
    const r = pnl([swap(1, "M", -1, 100), swap(2, "M", 8, -400)]);
    expect(r.realizedSol).toBeCloseTo(1); // 100 tokens' share of the proceeds, less cost
    expect(r.untrackedSol).toBeCloseTo(6);
  });

  it("leaves tokens with no recorded purchase out of the win rate", () => {
    const r = pnl([swap(1, "AIR", 5, -100), swap(2, "M", -1, 10), swap(3, "M", 0.5, -10)]);
    expect(r.realizedSol).toBeCloseTo(-0.5);
    expect(r.untrackedSol).toBeCloseTo(5);
    expect(r.winRate).toBe(0);
  });

  it("carries cost through a token to token swap", () => {
    // 2 SOL -> 100 A; half of A -> 500 B; B sold for 4 SOL; the other half of A for 1
    const r = pnl([
      swap(1, "A", -2, 100),
      swap(2, "B", 0, 500, { mint: "A", symbol: "A", amount: 50 }),
      swap(3, "B", 4, -500),
      swap(4, "A", 1, -50),
    ]);
    expect(r.totalSol).toBeCloseTo(3); // 5 SOL out, 2 SOL in
    expect(r.best).toMatchObject({ mint: "B", investedSol: 1 });
    expect(r.unrealizedSol).toBeCloseTo(0); // no phantom bag of A
    expect(r.untrackedSol).toBe(0);
  });
});

describe("fetchSwaps", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const buyTx = (sig: string, ts: number) => tx(sig, ts, -1e9 - FEE, [{ mint: "M", delta: 100 }]);
  const sellTx = (sig: string, ts: number) => tx(sig, ts, 3e9 - FEE, [{ mint: "M", delta: -100 }]);

  it("keeps going past short pages and empty search windows", async () => {
    const pages = [
      reply([sellTx("s2", 9)]),
      reply(
        {
          error:
            "Failed to find events within the search period. To continue search, query the API again with the `before-signature` parameter set to 2UKbsu95YzxG.",
        },
        404,
      ),
      reply([buyTx("b1", 3)]),
      reply([]),
    ];
    const cursors: Array<string | null> = [];
    vi.stubGlobal("fetch", async (u: string) => {
      cursors.push(new URL(u).searchParams.get("before-signature"));
      return pages.shift()!;
    });
    const r = await fetchSwaps(W, "k");
    expect(cursors).toEqual([null, "s2", "2UKbsu95YzxG", "b1"]);
    expect(r.swaps.map((s) => s.signature)).toEqual(["b1", "s2"]);
    expect(r.truncated).toBe(false);
  });

  it("replays a buy and sell in the same second in chain order", async () => {
    const pages = [reply([sellTx("s", 5), buyTx("b", 5)]), reply([])];
    vi.stubGlobal("fetch", async () => pages.shift()!);
    const r = pnl((await fetchSwaps(W, "k")).swaps);
    expect(r.realizedSol).toBeCloseTo(2 - 0.00001);
    expect(r.untrackedSol).toBe(0);
  });

  it("never counts a repeated page twice", async () => {
    vi.stubGlobal("fetch", async () => reply([buyTx("b", 5)]));
    expect((await fetchSwaps(W, "k")).swaps).toHaveLength(1);
  });

  it("surfaces real API errors", async () => {
    vi.stubGlobal("fetch", async () => reply({ error: "invalid api key" }, 401));
    await expect(fetchSwaps(W, "k")).rejects.toThrow("Helius 401");
  });
});

describe("getPrices", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the v3 response and converts USD to SOL", async () => {
    vi.stubGlobal("fetch", async (u: string) =>
      String(u).includes("/price/v3")
        ? new Response(JSON.stringify({ [WSOL]: { usdPrice: 60 }, M: { usdPrice: 3 } }))
        : new Response("", { status: 404 }),
    );
    expect(await getPrices(["M", "UNPRICED"])).toEqual({ solUsd: 60, tokenSol: { M: 0.05 } });
  });

  it("asks for at most 50 mints at a time", async () => {
    const sizes: number[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      const ids = new URL(u).searchParams.get("ids")!.split(",");
      sizes.push(ids.length);
      return new Response(JSON.stringify(Object.fromEntries(ids.map((id) => [id, { usdPrice: 1 }]))));
    });
    const mints = Array.from({ length: 60 }, (_, i) => `m${i}`);
    expect(Object.keys((await getPrices(mints)).tokenSol)).toHaveLength(60);
    expect(sizes).toEqual([50, 11]);
  });

  it("fails instead of inventing a price", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    await expect(getPrices(["M"])).rejects.toThrow("live prices");
  });
});
