# Degen PnL Card

Paste a Solana wallet → get a **shareable PnL card** built from its on-chain swap history. Realized + unrealized PnL in SOL and USD, win rate, best trade, downloadable PNG.

The wedge: meme traders want to *prove* their track record (to flex, to raise a fund, to land sponsorships). Today that's a screenshot you can fake in DevTools. This turns it into a card anyone can regenerate from the chain.

**Live:** https://pjdurden.github.io/degen-pnl-card/

## How it works

- **Read-only, bring-your-own-key.** Paste a wallet + a free [Helius](https://helius.dev) API key. The key is stored only in your browser (`localStorage`) and used only to call Helius directly. No backend, no secrets server-side.
- **Swap parsing.** Helius' Enhanced Transactions API (`type=SWAP`) is parsed from the wallet's net balance changes (`src/lib/helius.ts`), so routed swaps collapse to their two ends, wrapped SOL counts as SOL, network fees and tips are part of the price, and token-account rent is not. Failed transactions are ignored.
- **PnL engine.** Average-cost basis in SOL: buys add to the cost pool, sells realize against average cost, leftover bags are marked to current price. A token↔token swap moves the cost to the new token instead of realizing anything (`src/lib/pnl.ts`, fully unit-tested).
- **Live prices.** Current token prices (for unrealized PnL) and SOL/USD come from Jupiter's Price API v3 (`src/lib/prices.ts`). If it can't be reached you get an error, not a card with made-up prices.
- **Demo mode.** A bundled sample wallet renders a full card with zero setup.

## Honest limitations (MVP)

- **"Verified" ≠ cryptographically signed yet.** The card is generated client-side, so it proves *you can reproduce these numbers from the chain*, not that a trusted server attests them. Server-side fetch + signed cards are the first roadmap item (needs a backend; GitHub Pages can't host one).
- Only swaps are read, not plain transfers. Tokens **transferred in** (or bought before the scanned history) have no known cost, so their sale proceeds are left out of PnL and reported under the form. Tokens **transferred out** still look held.
- Fees of failed transactions are not counted. Swaps with several tokens on one side are skipped, and the UI says how many.
- USD figures convert SOL PnL at today's SOL price, not the price on the day of each trade.
- Token symbols fall back to a short mint prefix when metadata isn't resolved.
- History is capped at the most recent ~500 swap txns per wallet; the UI says so when the cap is hit.

## Roadmap

1. Backend fetch + **signed/verifiable cards** (the real "verified" claim) and OG-image links.
2. Symbol/logo resolution via token metadata.
3. Move to Helius [Parsed Events](https://www.helius.dev/docs/parsed-events.md): the Enhanced Transactions API is deprecated.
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
