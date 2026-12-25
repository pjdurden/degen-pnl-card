const SOL_MINT = "So11111111111111111111111111111111111111112";

// Jupiter's Price API v3 (v2 now answers 404). It quotes USD only, takes at most
// 50 mints per request and works without a key at a low rate.
// https://developers.jup.ag/docs/price
const PRICE_HOSTS = ["https://api.jup.ag/price/v3", "https://lite-api.jup.ag/price/v3"];
const MAX_IDS = 50;

export interface Prices {
  solUsd: number;
  /** SOL per token; mints Jupiter does not price are absent */
  tokenSol: Record<string, number>;
}

async function usdPrices(ids: string[]): Promise<Record<string, number>> {
  let failure = "";
  for (const host of PRICE_HOSTS) {
    try {
      const res = await fetch(`${host}?${new URLSearchParams({ ids: ids.join(",") })}`);
      if (!res.ok) {
        failure = `HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as Record<string, { usdPrice?: number } | null>;
      const out: Record<string, number> = {};
      for (const id of ids) {
        const p = json[id]?.usdPrice;
        if (typeof p === "number" && p > 0) out[id] = p;
      }
      return out;
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Couldn't load live prices from Jupiter (${failure}). Try again in a minute.`);
}

/**
 * Current SOL/USD and the price in SOL of each mint. Throws when prices can't be
 * loaded: a guessed SOL price or a zero for every open position would put a
 * wrong number on the card.
 */
export async function getPrices(mints: string[]): Promise<Prices> {
  const ids = [SOL_MINT, ...new Set(mints.filter((m) => m && m !== SOL_MINT))];
  const usd: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += MAX_IDS) Object.assign(usd, await usdPrices(ids.slice(i, i + MAX_IDS)));

  const solUsd = usd[SOL_MINT];
  if (!solUsd) throw new Error("Jupiter returned no SOL price. Try again in a minute.");
  const tokenSol: Record<string, number> = {};
  for (const id of ids.slice(1)) if (usd[id]) tokenSol[id] = usd[id] / solUsd;
  return { solUsd, tokenSol };
}
