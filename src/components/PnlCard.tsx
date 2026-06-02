import { forwardRef } from "react";
import type { PnlReport } from "../lib/types.ts";
import { fmtMultiple, fmtPct, fmtSol, fmtUsd, shortWallet, sinceLabel } from "../lib/format.ts";

const SITE = "degen-pnl.xyz";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] uppercase tracking-widest text-white/40">{label}</span>
      <span className="text-lg font-semibold text-white/90">{value}</span>
    </div>
  );
}

/** The shareable card. forwardRef so the parent can snapshot it to PNG. */
export const PnlCard = forwardRef<HTMLDivElement, { report: PnlReport }>(({ report }, ref) => {
  const up = report.totalSol >= 0;
  const pnlColor = up ? "text-win" : "text-loss";

  return (
    <div
      ref={ref}
      className="relative w-[600px] overflow-hidden rounded-3xl border border-white/10 p-8"
      style={{
        background:
          "radial-gradient(700px 300px at 80% -20%, rgba(168,85,247,0.25), transparent 60%), linear-gradient(160deg, #15101f 0%, #0a0a0f 70%)",
      }}
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-[0.3em] text-accent/80">Degen PnL</div>
          <div className="mt-1 font-mono text-sm text-white/60">{shortWallet(report.wallet)}</div>
        </div>
        <div className="text-right text-xs text-white/40">
          since {sinceLabel(report.since)}
        </div>
      </div>

      <div className="mt-8">
        <div className="text-[11px] uppercase tracking-widest text-white/40">Net PnL</div>
        <div className={`mt-1 text-6xl font-black tabular-nums ${pnlColor}`}>{fmtUsd(report.totalUsd)}</div>
        <div className={`mt-1 text-xl font-semibold tabular-nums ${pnlColor}`}>{fmtSol(report.totalSol)}</div>
      </div>

      <div className="mt-8 grid grid-cols-4 gap-3">
        <Stat label="Win rate" value={fmtPct(report.winRate)} />
        <Stat label="Tokens" value={String(report.tokensTraded)} />
        <Stat label="Trades" value={String(report.tradeCount)} />
        <Stat label="Volume" value={fmtSol(report.volumeSol).replace("+", "")} />
      </div>

      {report.best && report.best.totalSol > 0 && (
        <div className="mt-6 flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/40">Best trade</div>
            <div className="font-semibold text-white/90">${report.best.symbol}</div>
          </div>
          <div className="text-right">
            <div className="font-bold text-win tabular-nums">{fmtMultiple(report.best.multiple)}</div>
            <div className="text-xs text-white/50 tabular-nums">{fmtSol(report.best.totalSol)}</div>
          </div>
        </div>
      )}

      <div className="mt-7 flex items-center justify-between border-t border-white/10 pt-4">
        <div className="flex items-center gap-2 text-xs text-white/40">
          <span className="inline-block h-2 w-2 rounded-full bg-win" />
          {report.isDemo ? "Sample wallet" : "On-chain · read-only"}
        </div>
        <div className="font-mono text-xs text-white/40">{SITE}</div>
      </div>

      {report.isDemo && (
        <div className="pointer-events-none absolute right-4 top-4 rotate-12 rounded border border-accent/40 px-2 py-0.5 text-[10px] uppercase tracking-widest text-accent/70">
          demo
        </div>
      )}
    </div>
  );
});

PnlCard.displayName = "PnlCard";
