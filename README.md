# Worthwhere 哪里值得买

Compare tokenized US stocks across issuers on Solana.

[Snapshot preview](https://arucald.github.io/worthwhere/)

## Run locally

Requires Node.js 20+ and pnpm 9.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. No keys are required for the snapshot preview.

## Demo mode

The preview computes from supplied December 3, 2026 datasets. Independent verification against upstream sources is pending. The UI separates market and quote timestamps. Simulated buys create session-scoped holdings; full-lot simulated sales consume them. No transaction is signed or sent, and no payment request is made.

## CoinGecko

Snapshot market context includes tokenized-stock prices, trading venues and volumes. The server adapter will support `/rwas/markets`, `/rwas/{id}` and `/rwas/{id}/tickers`. Live integration is not enabled in this preview.

## Solana

Issuer tokens are identified by Solana mint addresses. The comparison model estimates quantities from sample buy and sell prices. There is no Jupiter execution adapter in this preview. Results are not executable quotes.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm check:public
```

## Deployment isolation

The preview is a standalone static build. It has no connection to any existing business server, database or credentials. Public pages cannot trigger paid upstream calls. Live data and payment services are disabled until separately configured and tested.

## Status

Implementation in progress. Video, final screenshots and submission links will be added after acceptance. Copyright and license text are pending owner confirmation.

## Preview behavior

- Browse all covered stocks before opening a stock detail; search and sort by sample volume or candidate gap.
- Set a 1,000–50,000 USDC budget. Amounts between supplied buckets use log-size interpolation.
- Compare only eligible issuer samples; restricted samples remain visible with exclusion reasons.
- Review an order before recording it. Sales require an existing simulated lot. Records persist within the browser tab via session storage.
- Share URLs preserve stock, amount and language.
- The developer page generates a local JSON example. No hosted API or x402 payments are available.

Unverified industry milestones and historical charts are omitted. Sample volume totals cover the supplied stock list only; repeated venue records without pair IDs are not aggregated.
