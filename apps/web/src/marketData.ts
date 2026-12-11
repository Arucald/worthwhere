import { createContext, useContext, useEffect, useState } from "react";
import fallback from "../../../demo-data/market-fallback.json";
import { sp, stamp } from "./core";
import { interpolate, type Quote, type MintUnits } from "../../../packages/quotes/src/index";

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
  /** Quote currency of the market (CoinGecko ticker target), when the refresh recorded it. */
  quote?: string;
};
export type Version = {
  iss: string;
  sym: string;
  mint: string;
  dec: number;
  logo: string | null;
  holders?: number | null;
  units?: MintUnits;
  /** USDC per token when buying $1K / $10K / $50K at the hourly refresh. */
  buy: (number | null)[];
  /** Loss in percent when the same tokens are sold straight back, per bucket. */
  rt: (number | null)[];
  /** Solana pools for this token by venue (CoinGecko onchain, hourly). Pools against USDC/USDT/SOL with $10K+ liquidity only. */
  pools?: SolPool[];
  /** Hourly closes over the last day from the deepest pool, oldest first. */
  spark?: number[] | null;
  liq?: number;
  vol24?: number;
  /** Liquidity-weighted pool price, USD. */
  px?: number | null;
  chg24?: number | null;
};
export type SolPool = { dex: string; name: string; jup: string | null; liq: number; vol: number; px: number; chg: number | null; pools: number; top: string };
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
  /** The listed stock's last regular-session price (Yahoo), collected by the hourly refresh. */
  stock?: { px: number; at: string; exchange?: string } | null;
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
  /** Solana-only totals over the tracked tokens' pools. */
  solana?: { tokens: number; liq: number; vol24: number; venues: number; pools: number };
  cex: { name: string; vol: number; spread: number | null }[];
  chains: { name: string; vol: number; dex: string[] }[];
  issuers: { name: string; vol: number; share: number }[];
  /** False until the first attempt to load data/market.json has finished, so the bundled snapshot is never shown as an answer before then. */
  settled?: boolean;
};
const bundled = fallback as unknown as MarketData;
export const MarketCtx = createContext<MarketData>(bundled);
export const useMarket = () => useContext(MarketCtx);
/**
 * Loads data/market.json, which the hourly GitHub Action rebuilds with the CoinGecko key on the server.
 * If it is missing or broken, the bundled snapshot is used and every date on the page says so.
 */
export function useMarketData() {
  const [data, setData] = useState<MarketData>({ ...bundled, settled: false });
  useEffect(() => {
    let off = false;
    let ctl: AbortController | null = null;
    const refresh = async () => {
      ctl?.abort();
      ctl = new AbortController();
      const current = ctl;
      const timeout = setTimeout(() => current.abort(), 10000);
      try {
        const r = await fetch(import.meta.env.BASE_URL + "data/market.json", { cache: "no-store", signal: current.signal });
        const j: unknown = r.ok ? await r.json() : null;
        if (!off && isMarketData(j)) setData({ ...j, settled: true });
        else if (!off) setData((d) => (d.settled ? d : { ...d, settled: true }));
      } catch {
        // Keep the last valid data and its original timestamp.
        if (!off && !current.signal.aborted) setData((d) => (d.settled ? d : { ...d, settled: true }));
      } finally {
        clearTimeout(timeout);
      }
    };
    void refresh();
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 60000);
    const visible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => {
      off = true;
      ctl?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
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

export function isMarketData(value: unknown): value is MarketData {
  const x = value as MarketData | null;
  const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const nullable = (v: unknown) => v === null || finite(v);
  const texts = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === "string");
  try {
    return !!x && ["live", "snapshot"].includes(x.mode) &&
      Number.isFinite(Date.parse(x.asOf)) && Number.isFinite(Date.parse(x.quotesAsOf)) &&
      [x.kpis.tokenCap, x.kpis.tokenCount, x.kpis.tokenVol, x.kpis.tokenVolCount, x.kpis.coveredVol, x.kpis.coveredPerp].every(finite) && nullable(x.kpis.coveredCexShare) &&
      Array.isArray(x.stocks) && x.stocks.length > 0 && x.stocks.every((s) =>
        [s.id, s.tic, s.cn, s.en].every((v) => typeof v === "string") && nullable(s.ref) &&
        texts(s.refVenues) && finite(s.spot) && finite(s.perp) &&
        (s.gap10k === null || (finite(s.gap10k.usd) && typeof s.gap10k.best === "string" && typeof s.gap10k.worst === "string")) &&
        Array.isArray(s.venues) && s.venues.every((v) => typeof v.venue === "string" && typeof v.token === "string" && finite(v.px) && finite(v.vol) && nullable(v.spread)) &&
        Array.isArray(s.versions) && s.versions.every((v) => typeof v.iss === "string" && typeof v.mint === "string" &&
          Number.isInteger(v.dec) && v.dec >= 0 && v.dec <= 18 &&
          Array.isArray(v.buy) && v.buy.length === 3 && v.buy.every(nullable) &&
          Array.isArray(v.rt) && v.rt.length === 3 && v.rt.every(nullable))) &&
      Array.isArray(x.cex) && x.cex.every((v) => typeof v.name === "string" && finite(v.vol) && nullable(v.spread)) &&
      Array.isArray(x.chains) && x.chains.every((v) => typeof v.name === "string" && finite(v.vol) && texts(v.dex)) &&
      Array.isArray(x.issuers) && x.issuers.every((v) => typeof v.name === "string" && finite(v.vol) && finite(v.share));
  } catch { return false; }
}

/** "today 12:05" or "Dec 9, 12:05": when the hourly quotes were collected. */
export function quoteTime(m: MarketData, en: boolean, now = Date.now()) {
  const t = Date.parse(m.quotesAsOf), d = new Date(t), today = new Date(now);
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === today.toDateString() ? (en ? `today ${hhmm}` : `今天 ${hhmm}`) : stamp(t, en);
}
/**
 * Where hourly numbers came from, in one phrase. Three sources exist on the site:
 * live Jupiter quotes (said by SourceLine), the hourly refresh, and the bundled snapshot.
 * The refresh is scheduled hourly but GitHub may run it late, so only the real time is shown.
 */
export function hourlyBasis(m: MarketData, en: boolean, now = Date.now()) {
  return m.mode === "live"
    ? en ? `quotes from ${quoteTime(m, en, now)}` : `${sp(quoteTime(m, en, now))}的报价`
    : en ? `old data from ${stamp(m.quotesAsOf, en)}, not current` : `${sp(stamp(m.quotesAsOf, en))}的旧数据，不是现在的价格`;
}
