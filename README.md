# Degen PnL Card

Paste a Solana wallet → get a **shareable PnL card** built from its on-chain swap history. Realized + unrealized PnL in SOL and USD, win rate, best trade, downloadable PNG.

The wedge: meme traders want to *prove* their track record (to flex, to raise a fund, to land sponsorships). Today that's a screenshot you can fake in DevTools. This turns it into a card anyone can regenerate from the chain.

**Live:** https://pjdurden.github.io/degen-pnl-card/

## How it works

- **Read-only, bring-your-own-key.** Paste a wallet + a free [Helius](https://helius.dev) API key. The key is stored only in your browser (`localStorage`) and used only to call Helius directly. No backend, no secrets server-side.
- **Swap parsing.** Helius' Enhanced Transactions API (`type=SWAP`) is parsed into normalized SOL↔token legs (`src/lib/helius.ts`).
- **PnL engine.** Average-cost basis in SOL: buys add to the cost pool, sells realize against average cost, leftover bags are marked to current price (`src/lib/pnl.ts`, fully unit-tested).
- **Live prices.** Current token prices (for unrealized PnL) and SOL/USD come from Jupiter's keyless price API, with graceful fallback (`src/lib/prices.ts`).
- **Demo mode.** A bundled sample wallet renders a full card with zero setup.

## Honest limitations (MVP)

- **"Verified" ≠ cryptographically signed yet.** The card is generated client-side, so it proves *you can reproduce these numbers from the chain*, not that a trusted server attests them. Server-side fetch + signed cards are the first roadmap item (needs a backend; GitHub Pages can't host one).
- Only **SOL-quoted** swaps are counted (the meme-coin norm). USDC-quoted and token↔token legs are skipped.
- Token symbols fall back to a short mint prefix when metadata isn't resolved.
- History is capped at the most recent ~500 swap txns per wallet; the UI says so when the cap is hit.

## Roadmap

1. Backend fetch + **signed/verifiable cards** (the real "verified" claim) and OG-image links.
2. Symbol/logo resolution via token metadata.
3. Multi-quote (USDC) support and token↔token routing.
4. Public leaderboard + claimable profile (the distribution loop).
5. B2B export: signed CSV/PDF track record for funds and accountants.

## Develop

```bash
bun install
bun run dev      # local dev server
bun run test     # unit tests for the PnL engine + swap parser
bun run build    # production build to dist/
```

Deploys automatically to GitHub Pages on push to `main` (`.github/workflows/deploy.yml`).

## License

MIT
