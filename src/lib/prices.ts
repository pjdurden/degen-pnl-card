const SOL_MINT = "So11111111111111111111111111111111111111112";

// Jupiter's keyless price API. Endpoints have moved around; try the lite host
// first, then the legacy host. Any failure degrades gracefully to a fallback.
const PRICE_HOSTS = ["https://lite-api.jup.ag/price/v2", "https://api.jup.ag/price/v2"];

const FALLBACK_SOL_USD = 150;

async function jupPrice(ids: string[], vsToken?: string): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  const q = new URLSearchParams({ ids: ids.join(",") });
  if (vsToken) q.set("vsToken", vsToken);
  for (const host of PRICE_HOSTS) {
    try {
      const res = await fetch(`${host}?${q.toString()}`);
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: Record<string, { price?: string | number } | null> };
      const out: Record<string, number> = {};
      for (const id of ids) {
        const v = json.data?.[id]?.price;
        out[id] = v == null ? 0 : Number(v);
      }
      return out;
    } catch {
      // try next host
    }
  }
  return Object.fromEntries(ids.map((id) => [id, 0]));
}

/** Current USD price of SOL, with a static fallback if the API is unreachable. */
export async function getSolUsd(): Promise<number> {
  const p = await jupPrice([SOL_MINT]);
  return p[SOL_MINT] > 0 ? p[SOL_MINT] : FALLBACK_SOL_USD;
}

/** Current price (in SOL) of each mint. Missing/unpriced mints resolve to 0. */
export async function getPricesSol(mints: string[]): Promise<Record<string, number>> {
  const unique = [...new Set(mints)].filter((m) => m && m !== SOL_MINT);
  return jupPrice(unique, SOL_MINT);
}
