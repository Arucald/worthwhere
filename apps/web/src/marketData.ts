import { createContext, useContext, useEffect, useState } from "react";
import fallback from "../../../demo-data/market-fallback.json";
import { interpolate, type Quote } from "../../../packages/quotes/src/index";

export type Venue = {
  venue: string;
  kind: "cex" | "dex" | "issuer";
  chain: string | null;
  token: string;
  px: number;
  vol: number;
  spread: number | null;
  pools: number;
  url: string | null;
};
export type Version = {
  iss: string;
  sym: string;
  mint: string;
  dec: number;
  logo: string | null;
  holders?: number | null;
  /** USDC per token when buying $1K / $10K / $50K at the hourly refresh. */
  buy: (number | null)[];
  /** Loss in percent when the same tokens are sold straight back, per bucket. */
  rt: (number | null)[];
};
export type Stock = {
  id: string;
  tic: string;
  cn: string;
  en: string;
  ref: number | null;
  refSource: "perps" | "coingecko" | null;
  refVenues: string[];
  spot: number;
  perp: number;
  venues: Venue[];
  versions: Version[];
  gap10k: { best: string; worst: string; usd: number } | null;
};
export type MarketData = {
  asOf: string;
  quotesAsOf: string;
  mode: "live" | "snapshot";
  kpis: {
    tokenCap: number;
    tokenCount: number;
    tokenVol: number;
    tokenVolCount: number;
    coveredVol: number;
    coveredCexShare: number | null;
    coveredPerp: number;
  };
  stocks: Stock[];
  cex: { name: string; vol: number; spread: number | null }[];
  chains: { name: string; vol: number; dex: string[] }[];
  issuers: { name: string; vol: number; share: number }[];
};
const bundled = fallback as unknown as MarketData;
export const MarketCtx = createContext<MarketData>(bundled);
export const useMarket = () => useContext(MarketCtx);
/**
 * Loads data/market.json, which the hourly GitHub Action rebuilds with the CoinGecko key on the server.
 * If it is missing or broken, the bundled snapshot is used and every date on the page says so.
 */
export function useMarketData() {
  const [data, setData] = useState<MarketData>(bundled);
  useEffect(() => {
    let off = false;
    fetch(import.meta.env.BASE_URL + "data/market.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!off && j && Array.isArray(j.stocks) && j.stocks.length) setData(j);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  return data;
}
export const findStock = (m: MarketData, tic: string) => m.stocks.find((s) => s.tic === tic) ?? m.stocks[0];
/** Quotes estimated from the hourly buckets. Used only when Jupiter cannot be reached from the browser. */
export function bucketQuotes(m: MarketData, tic: string, amount: number): Quote[] {
  const s = findStock(m, tic);
  return s.versions.flatMap((v) => {
    const price = interpolate(v.buy, amount);
    if (!price) return [];
    const i = amount < 3162 ? 0 : amount < 22360 ? 1 : 2;
    return [
      {
        issuer: v.iss,
        mint: v.mint,
        price,
        shares: amount / price,
        amount,
        reference: s.ref,
        roundTripPct: v.rt[i],
        evidence: m.mode === "live" ? "hourly" : "snapshot",
        logo: v.logo,
        holders: v.holders ?? null,
        method: "",
        asOf: m.quotesAsOf,
      } satisfies Quote,
    ];
  });
}
