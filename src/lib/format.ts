export function fmtSol(n: number): string {
  const s = Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
  return `${n > 0 ? "+" : ""}${s} SOL`;
}

export function fmtUsd(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function fmtPct(frac: number): string {
  return `${Math.round(frac * 100)}%`;
}

export function fmtMultiple(m: number): string {
  if (!Number.isFinite(m) || m === 0) return "—";
  return `${m > 0 ? "+" : ""}${m.toFixed(1)}x`;
}

export function shortWallet(w: string): string {
  return w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w;
}

export function sinceLabel(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}
