# Worthwhere 哪里值得买

Compare tokenized US stocks across issuers on Solana before you trade. Built for the CoinGecko × Superteam "Long Tail" hackathon, **Trading** track.

[Live preview](https://arucald.github.io/worthwhere/)

The same US stock is issued on Solana as separate tokens by xStocks, Ondo, Backpack and Securitize. Worthwhere asks Jupiter what each one would give you for the same amount of USDC, converts every answer into comparable token amounts, and shows which issuer gives the most, what selling straight back would quote, and how far each price sits from a reference. Trading is simulated: no wallet is connected and nothing is signed or sent.

## How it works

Three sources, each with one job:

| Source | Job |
| --- | --- |
| CoinGecko API | Which assets to compare, market context for every exchange and chain, and the reference price |
| Jupiter (`lite-api.jup.ag/ultra/v1/order`, no key) | A quote for the amount the user types, for every issuer, plus a separate quote for selling the same tokens back |
| Solana mint accounts (`getMultipleAccounts`) | Each token's decimals and Scaled UI Amount multiplier, so raw onchain amounts become comparable token amounts |

For each comparison:

```text
raw tokens        U = outAmount / 10^decimals
displayed tokens  Q = U × multiplier (the multiplier in effect now, from the mint)
price per token   P = amount / Q
round-trip gap    R = (amount − sell-back USDC) / amount
gap vs. best      (Q_best − Q_i) × reference price
```

- The sell-back request uses the buy response's raw `outAmount`, not a rounded display amount.
- Issuers are ranked by Q. An issuer is shown but never recommended if it needs a whitelist (Securitize), has no sell-back quote, has a round-trip gap above 1%, has no reference price, or sits more than 3% from it. The headline number is the cost of a wrong pick: how many fewer tokens the worst quoted issuer gives than the best eligible one (whitelisted issuers aside), valued at the reference price. Issuers that are not recommended still count here, because a user could still pick them. When that cost is under 0.3% of the amount and every quoted issuer is eligible, the page says any of them is fine. These are project rules, not a judgement on any issuer.
- The round-trip gap comes from two independent quotes. Nothing executes, so it is not a realised loss, and a negative value is not a profit.
- The reference price is the volume-weighted price of the stock's perpetuals on CoinGecko, or CoinGecko's composite token price when there are none. It is not an official exchange price or a redemption value.
- A quote means Jupiter can price the swap. It does not mean a given user's region or account can buy the token, and a token is not the share itself. Each issuer's own terms apply.

## What refreshes when

- **Every comparison:** Jupiter quotes, live from the browser. Quotes expire after 30 seconds.
- **Hourly, best effort:** a scheduled GitHub Action runs `scripts/refresh-data.ts`. It reads CoinGecko with the `COINGECKO_API_KEY` repository secret, reads the mint accounts, and quotes $1K / $10K / $50K for every issuer. The result is `data/market.json`. GitHub can start scheduled runs late or skip them, so pages always show the real collection time; the workflow can also be run by hand from the Actions tab. The key never reaches the browser, the build output or the logs. The home page example uses these hourly quotes; the trade page always asks Jupiter live.
- **If the hourly data is missing:** the page uses the snapshot bundled in `demo-data/market-fallback.json`, says so with its date, and turns simulated ordering off.
- **If the multipliers are older than 3 days, missing, changing within 15 minutes, or changed during a quote:** simulated ordering is off for that token and the page says why.

Mint-account requests retry three times. If they still fail, fresh CoinGecko data is published with conversion metadata absent; affected tokens cannot be ordered. Known multiplier activations pause quotes and simulated orders for 15 minutes before and after the effective time; balance display still uses the applicable multiplier.

## Simulated trading

No wallet is connected, nothing is signed and no funds move. A simulated buy records the raw token amount in the browser's local storage; a simulated sell asks Jupiter for a real quote on that exact raw amount. Wallet-dependent costs (network fee, priority fee, account rent) are shown as unknown, because Jupiter only reports them for a transaction built for a wallet. A link opens the same swap on Jupiter for anyone who wants to trade for real.

Failure states can be shown on purpose: add `&sim=timeout` (one issuer never answers) or `&sim=down` (nothing answers) to a trade link.

## For AI agents

Agents get the same comparison as the site, free and without a key.

- **MCP server** (stdio): `npx tsx mcp/server.ts`. Tools: `compare_stock_quote {symbol, amount_usdc}` and `list_stocks`.
  Claude Code: `claude mcp add worthwhere -- npx tsx $PWD/mcp/server.ts`. Claude Desktop / Cursor: add a stdio server with command `npx` and args `["tsx", "/path/to/worthwhere/mcp/server.ts"]`.
- **TypeScript**: `compare("AAPL", 10000)` from `packages/agent/compare.ts` returns `best`, `avoid` (with `gives_less_usd`), every live quote and the official mints.
- **CLI**: `npx tsx scripts/compare.ts AAPL 10000`.
- **Static JSON, hourly**: `https://arucald.github.io/worthwhere/data/quotes.json` gives best and avoid for each stock at $1K / $10K / $50K.

Live answers come from Jupiter; the token list and Solana pools come from CoinGecko onchain data in the hourly snapshot.

## Run locally

Requires Node.js 20+ and pnpm 9.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. The page works without any key: Jupiter quotes are keyless, and without `data/market.json` it uses the bundled snapshot.

To build fresh market data you need a CoinGecko Pro key:

```sh
cp .env.example .env          # then put your key in .env
set -a; . ./.env; set +a
pnpm refresh                  # writes apps/web/public/data/market.json
```

## CoinGecko API

Market data provided by [CoinGecko](https://www.coingecko.com/en/api).

| Endpoint | Used for |
| --- | --- |
| `/rwas/markets` | Market cap and number of stocks and ETFs with tokens |
| `/rwas/{id}/tickers` | Every exchange, DEX and issuer app trading each stock: price, 24h volume, spread |
| `/derivatives` | Perpetuals with `rwa_id`: reference price (volume-weighted) and perp volume |
| `/coins/markets?category=tokenized-stock` | Token-level volume for the issuer leaderboard |

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm check:public
```

## Deployment

The preview is a standalone static build on GitHub Pages with no connection to any other server or database. The only secret is the CoinGecko key used by the scheduled build. Public pages never trigger paid calls.

## Status

Demo video and final screenshots will be linked here. License to be confirmed by the owner.

## Stock price check

The "fair price" check compares the chosen token's quote with the listed stock itself:

- US market open: trade.xyz's oracle price on Hyperliquid (`api.hyperliquid.xyz`, keyless, read in the browser). On Dec 10, 2026 it matched Yahoo's Nasdaq/NYSE price within 0.1% for all 11 covered stocks. SPY and QQQ have no feed and use the hourly price with its time shown.
- US market closed: the last regular-session price from Yahoo, collected by the hourly refresh (`stock` in `data/market.json`).

Ranking is unchanged and still uses the reference price. Pyth's Hermes API was considered but needs a paid key since Aug 26, 2026.

## Simulated portfolio

`#/portfolio` lists simulated buys (kept in this browser only) and values each one at a live Jupiter sell quote. Trading is simulated for the contest; a wallet-connected build would fill the same picks on Jupiter.
