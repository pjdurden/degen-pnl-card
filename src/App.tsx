import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { PnlCard } from "./components/PnlCard.tsx";
import { demoReport, liveReport } from "./lib/report.ts";
import { fmtUsd } from "./lib/format.ts";
import type { PnlReport } from "./lib/types.ts";

const KEY_STORAGE = "degen-pnl.helius-key";

export function App() {
  const [wallet, setWallet] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [report, setReport] = useState<PnlReport | null>(null);
  const [note, setNote] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // remember the Helius key locally (never sent anywhere but Helius)
  useEffect(() => {
    const saved = localStorage.getItem(KEY_STORAGE);
    if (saved) setApiKey(saved);
  }, []);
  useEffect(() => {
    if (apiKey) localStorage.setItem(KEY_STORAGE, apiKey);
  }, [apiKey]);

  function reset() {
    setError(undefined);
    setNote(undefined);
  }

  function showDemo() {
    reset();
    const { report, note } = demoReport(Math.floor(Date.now() / 1000));
    setReport(report);
    setNote(note);
  }

  async function generate() {
    reset();
    const w = wallet.trim();
    if (w.length < 32 || w.length > 44) {
      setError("That doesn't look like a Solana address.");
      return;
    }
    if (!apiKey.trim()) {
      setError("A Helius API key is required for real wallets. Get a free one at helius.dev, or try the demo.");
      return;
    }
    setLoading(true);
    try {
      const { report, note } = await liveReport(w, apiKey.trim(), Math.floor(Date.now() / 1000));
      setReport(report);
      setNote(note);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to build the report.");
    } finally {
      setLoading(false);
    }
  }

  async function download() {
    if (!cardRef.current) return;
    const dataUrl = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = "degen-pnl.png";
    a.click();
  }

  function share() {
    if (!report) return;
    const text = `My on-chain degen PnL: ${fmtUsd(report.totalUsd)} across ${report.tokensTraded} tokens. Prove yours 👇`;
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  }

  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-8 px-5 py-12">
      <header>
        <h1 className="text-3xl font-black tracking-tight">
          Degen <span className="text-accent">PnL</span> Card
        </h1>
        <p className="mt-2 text-sm text-white/50">
          Paste a Solana wallet, get a shareable card from its on-chain swap history. Read-only — your key stays in
          your browser.
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-panel/60 p-5">
        <input
          value={wallet}
          onChange={(e) => setWallet(e.target.value)}
          placeholder="Solana wallet address"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono text-sm outline-none focus:border-accent/60"
        />
        <input
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="Helius API key (free at helius.dev)"
          type="password"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono text-sm outline-none focus:border-accent/60"
        />
        <div className="flex gap-3">
          <button
            onClick={generate}
            disabled={loading}
            className="flex-1 rounded-xl bg-accent px-4 py-3 font-semibold text-white transition hover:bg-accent/80 disabled:opacity-50"
          >
            {loading ? "Scanning chain…" : "Generate my card"}
          </button>
          <button
            onClick={showDemo}
            className="rounded-xl border border-white/15 px-4 py-3 font-semibold text-white/80 transition hover:bg-white/5"
          >
            Try demo
          </button>
        </div>
        {error && <p className="text-sm text-loss">{error}</p>}
        {note && !error && <p className="text-sm text-white/50">{note}</p>}
      </section>

      {report && (
        <section className="flex flex-col items-center gap-4">
          <PnlCard ref={cardRef} report={report} />
          <div className="flex gap-3">
            <button
              onClick={download}
              className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/5"
            >
              Download PNG
            </button>
            <button
              onClick={share}
              className="rounded-xl bg-white/90 px-4 py-2 text-sm font-semibold text-black transition hover:bg-white"
            >
              Share on X
            </button>
          </div>
        </section>
      )}

      <footer className="mt-auto text-center text-xs text-white/30">
        Not financial advice. PnL is computed in SOL terms from SOL-quoted swaps; tokens still held are marked to
        current Jupiter prices.
      </footer>
    </div>
  );
}
