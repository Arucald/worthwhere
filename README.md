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

The preview replays supplied December 3, 2026 Jupiter and CoinGecko snapshots. Dates are shown in the UI. Trades and payments are simulated. It never signs, sends or settles transactions. Historical observations and estimates are labelled separately.

## CoinGecko

Snapshot market context includes tokenized-stock prices, trading venues and volumes. The server adapter will support `/rwas/markets`, `/rwas/{id}` and `/rwas/{id}/tickers`. Live integration is not enabled in this preview.

## Solana

Issuer tokens are identified by Solana mint addresses. The comparison model supports buying and selling through Jupiter. Preview results are historical, not executable quotes.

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
