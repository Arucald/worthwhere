# Worthwhere 哪里值得买

Compare tokenized US stocks across issuers on Solana.

[Live preview](https://arucald.github.io/worthwhere/)

## Run locally

Requires Node.js 20+ and pnpm 9.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. No keys are required: quotes come from Jupiter's pub## How it works

- **Quotes are live.** For every comparison the page asks Jupiter Ultra (`lite-api.jup.ag/ultra/v1/order`, no key) to buy the stock token from each Solana issuer with USDC, then asks for selling the same tokens straight back. Ranking uses tokens received; issuers that need a whitelist, cannot be sold back, lose more than 1% on the round trip, or sit more than 3% from the reference price are shown but never recommended (`packages/quotes`).
- **Market data refreshes hourly.** A scheduled GitHub Action runs `scripts/refresh-data.ts` with the `COINGECKO_API_KEY` repository secret. The key never reaches the browser, the build output or the logs.
- **Trading is simulated.** No wallet is connected and no transaction is signed or sent. Simulated holdings live in the browser's local storage. A link opens the same swap on Jupiter for anyone who wants to trade for real.
- If Jupiter cannot be reached, the page shows the hourly estimates with their time and disables ordering.
- Failure states can be shown on purpose: add `?sim=timeout` (one issuer never answers) or `?sim=down` (nothing answers) to a trade link.

## CoinGecko API

| Endpoint | Used for |
| --- | --- |
| `/rwas/markets` | Market cap and count of all stock and ETF tokens |
| `/rwas/{id}/tickers` | Every exchange and DEX for each stock: last price, 24h volume, spread |
| `/derivatives` | Perpetuals with `rwa_id`: reference price (volume-weighted) and perp volume |
| `/coins/markets?category=tokenized-stock` | Token-level volume for the issuer leaderboard |

## Solana

Issuer tokens are identified by Solana mint addresses (`demo-data/stocks.json`); every address links to Solscan. Quotes and routes come from Jupiter on Solana mainnet.

 tokens are identified by Solana mint addresses. The comparison model supports buying and selling through Jupiter. Preview results are historical, not executable quotes.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm check:public
```

## Deployment isolation

The preview is a standalone static build on GitHub Pages. It has no connection to any existing business server or database. The only secret is the CoinGecko key used by the scheduled build. Public pages never trigger paid calls.

## Status

Implementation in progress. Video, final screenshots and submission links will be added after acceptance. Copyright and license text are pending owner confirmation.
