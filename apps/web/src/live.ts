import { useEffect, useRef, useState } from "react";
import {
  quoteBuy,
  quoteSell,
  unitScale,
  assertUnitsTradable,
  type MintUnits,
  rankQuotes,
  RESTRICTED,
  QuoteError,
  type BuyQuote,
  type Quote,
} from "../../../packages/quotes/src/index";
import { bucketQuotes, findStock, useMarket, type MarketData } from "./marketData";

export const MIN_AMOUNT = 10;
export const MAX_AMOUNT = 100000;
/** A quote older than this cannot be confirmed. */
export const QUOTE_TTL = 30000;

/** Demo switches, so every failure state can be shown on stage: ?sim=timeout (one issuer never answers) or ?sim=down (nothing answers). */
export function simMode(): "timeout" | "down" | null {
  const v = new URLSearchParams(location.hash.split("?")[1] || "").get("sim") ?? new URLSearchParams(location.search).get("sim");
  return v === "timeout" || v === "down" ? v : null;
}

export type IssuerState =
  | { issuer: string; state: "waiting" }
  | { issuer: string; state: "ok"; quote: BuyQuote; ms: number }
  | { issuer: string; state: "failed"; why: FailReason; ms: number };

/**
 * Why one issuer has no quote. Each reason gets its own short message on the page:
 * timeout (no answer in time), no-route (Jupiter said there is no route), no-quote (Jupiter answered with an error),
 * limited (HTTP 429), units (the token's quantity conversion is missing, stale or changed), error (network).
 */
export type FailReason = "timeout" | "no-route" | "no-quote" | "limited" | "units" | "units-transition" | "restricted" | "error";
export function failReason(e: unknown): FailReason {
  if (/mint units activation/i.test(String((e as Error)?.message))) return "units-transition";
  if (!(e instanceof QuoteError)) return /mint units/i.test(String((e as Error)?.message)) ? "units" : "error";
  if (/mint (units|decimals)/i.test(e.message)) return "units";
  if (e.kind === "timeout") return "timeout";
  if (e.kind === "no-route") return "no-route";
  if (e.kind === "http") return /\b429\b/.test(e.message) ? "limited" : "no-quote";
  return "error";
}

export type QuoteRun = {
  /** Unique per run; an order is bound to it. */
  id: string;
  symbol: string;
  amount: number;
  status: "loading" | "done" | "failed";
  /** live: every number came from Jupiter just now. hourly/snapshot: Jupiter could not be reached; bucket estimates are shown. */
  source: "live" | "hourly" | "snapshot";
  issuers: IssuerState[];
  at: number;
  ranked: ReturnType<typeof rankQuotes>;
  /** Set when a fallback was shown because every issuer failed for the same reason (for example stale units). */
  cause?: FailReason;
};

const cache = new Map<string, QuoteRun>();
let seq = 0;

function toQuote(q: BuyQuote, amount: number, ref: number | null, holders: number | null | undefined, logo: string | null): Quote {
  return {
    issuer: q.issuer,
    mint: q.mint,
    price: q.price,
    shares: q.tokens,
    amount,
    roundTripPct: q.roundTripPct,
    reference: ref,
    evidence: "live",
    logo,
    holders: holders ?? null,
    method: q.buy.router,
    asOf: new Date().toISOString(),
    raw: { buy: q.buy.raw, sell: q.sell?.raw ?? null, multiplier: q.multiplier, costs: q.buy.costs },
  };
}

/**
 * Live buy quotes from Jupiter for every Solana issuer of one stock, plus the sell-back of the same tokens.
 * Results are kept for 30 s per stock and amount, so switching language or coming back does not ask again.
 */
export function useQuotes(market: MarketData, symbol: string, amount: number | null, nonce: number) {
  const [run, setRun] = useState<QuoteRun | null>(null);
  const live = useRef<AbortController | null>(null);
  useEffect(() => {
    if (amount === null || market.settled === false) {
      setRun(null);
      return;
    }
    const key = `${symbol}|${amount}|${simMode() ?? ""}`;
    const hit = cache.get(key);
    if (hit && hit.status === "done" && Date.now() - hit.at < QUOTE_TTL && nonce === 0) {
      setRun(hit);
      return;
    }
    live.current?.abort();
    const ctl = new AbortController();
    live.current = ctl;
    const stock = findStock(market, symbol);
    const sim = simMode();
    const started = Date.now();
    const id = `q${++seq}-${started}`;
    let states: IssuerState[] = stock.versions.map((v) => ({ issuer: v.iss, state: "waiting" }));
    const rank = () =>
      rankQuotes(
        states.flatMap((s) => {
          if (s.state !== "ok") return [];
          const v = stock.versions.find((x) => x.iss === s.issuer)!;
          return [toQuote(s.quote, amount, stock.ref, v.holders, v.logo)];
        }),
      );
    const push = (status: QuoteRun["status"], source: QuoteRun["source"] = "live", ranked = rank(), cause?: FailReason) => {
      const r: QuoteRun = { id, symbol, amount, status, source, issuers: states, at: started, ranked, cause };
      if (!ctl.signal.aborted) setRun(r);
      return r;
    };
    push("loading");
    (async () => {
      await Promise.all(
        stock.versions.map(async (v, i) => {
          const t0 = Date.now();
          // Restricted issuers need an account and whitelist; they are listed but never asked, so their errors never reach the page.
          if (RESTRICTED.has(v.iss)) {
            states = states.map((s) => (s.issuer === v.iss ? { issuer: v.iss, state: "failed", why: "restricted", ms: 0 } : s));
            return;
          }
          await new Promise((r) => setTimeout(r, i * 150));
          try {
            if (sim === "down" || (sim === "timeout" && i === stock.versions.length - 1)) {
              await new Promise((r, j) => setTimeout(() => j(new QuoteError("timeout", "sim")), sim === "down" ? 1500 : 5000));
            }
            assertUnitsTradable(v.units!);
            const q = await quoteBuy({ iss: v.iss, mint: v.mint, dec: v.dec, units: v.units }, amount, { signal: ctl.signal, timeoutMs: 5000 });
            states = states.map((s) => (s.issuer === v.iss ? { issuer: v.iss, state: "ok", quote: q, ms: Date.now() - t0 } : s));
          } catch (e) {
            if (ctl.signal.aborted) return;
            const why = failReason(e);
            states = states.map((s) => (s.issuer === v.iss ? { issuer: v.iss, state: "failed", why, ms: Date.now() - t0 } : s));
          }
          push("loading");
        }),
      );
      if (ctl.signal.aborted) return;
      const ok = states.some((s) => s.state === "ok");
      const asked = states.filter((s) => !(s.state === "failed" && s.why === "restricted"));
      if (ok) {
        cache.set(key, push("done"));
        return;
      }
      // Nothing reached us. In a real outage there is nothing to compare; the bucket estimate is shown only as a labelled fallback.
      const fallback = sim === "down" ? [] : bucketQuotes(market, symbol, amount);
      const whys = new Set(asked.map((s) => (s.state === "failed" ? s.why : null)));
      const cause = whys.size === 1 ? ([...whys][0] ?? undefined) : undefined;
      if (fallback.length) push("done", market.mode === "live" ? "hourly" : "snapshot", rankQuotes(fallback), cause);
      else push("failed", "live", rank(), cause);
    })();
    return () => ctl.abort();
  }, [market, symbol, amount, nonce]);
  return run;
}

/** Retries one issuer that failed, without asking the others again. */
export async function retryIssuer(market: MarketData, run: QuoteRun, issuer: string): Promise<QuoteRun> {
  const stock = findStock(market, run.symbol);
  const v = stock.versions.find((x) => x.iss === issuer)!;
  const t0 = Date.now();
  let states = run.issuers;
  try {
    assertUnitsTradable(v.units!);
    const q = await quoteBuy({ iss: v.iss, mint: v.mint, dec: v.dec, units: v.units }, run.amount, { timeoutMs: 5000 });
    states = states.map((s) => (s.issuer === issuer ? { issuer, state: "ok", quote: q, ms: Date.now() - t0 } : s));
  } catch (e) {
    const why = failReason(e);
    states = states.map((s) => (s.issuer === issuer ? { issuer, state: "failed", why, ms: Date.now() - t0 } : s));
  }
  const ranked = rankQuotes(
    states.flatMap((s) => {
      if (s.state !== "ok") return [];
      const vv = stock.versions.find((x) => x.iss === s.issuer)!;
      return [toQuote(s.quote, run.amount, stock.ref, vv.holders, vv.logo)];
    }),
  );
  const next: QuoteRun = { ...run, id: `q${++seq}-${Date.now()}`, issuers: states, ranked, source: "live", at: run.at, status: ranked.rows.length ? "done" : "failed" };
  const cacheKey = `${run.symbol}|${run.amount}|${simMode() ?? ""}`;
  const current = cache.get(cacheKey);
  if (!current || current.id === run.id) cache.set(cacheKey, next);
  return next;
}

/* ---------- simulated holdings ---------- */
export type Holding = { id: string; symbol: string; issuer: string; mint: string; dec: number; tokens: number; cost: number; at: number; units?: MintUnits; multiplier?: number;
  /** Dollars more than the worst quoted issuer would have given, summed over buys; worstIssuer is the last one compared. */
  edgeUsd?: number; worstIssuer?: string };
const KEY = "ww-holdings";
export function readHoldings(): Holding[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((h): h is Holding => !!h && typeof h === "object" &&
      [h.id, h.symbol, h.issuer, h.mint].every((v) => typeof v === "string" && v.length > 0) &&
      Number.isInteger(h.dec) && h.dec >= 0 && h.dec <= 18 &&
      Number.isFinite(h.tokens) && h.tokens > 0 && Number.isFinite(h.cost) && h.cost >= 0 &&
      Number.isFinite(h.at));
  } catch {
    return [];
  }
}
function writeHoldings(h: Holding[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(h));
  } catch {}
  dispatchEvent(new Event("ww:holdings"));
}
export function addHolding(input: Omit<Holding, "id" | "at">) {
  // Persist unscaled token units, including legacy holdings; corporate actions never change raw balances.
  const h = { ...input, tokens: Math.round(input.tokens / (input.multiplier ?? 1) * 10 ** input.dec) / 10 ** input.dec, multiplier: undefined, units: undefined };
  const all = readHoldings();
  const same = all.find((x) => x.symbol === h.symbol && x.issuer === h.issuer);
  if (same) {
    same.tokens = Math.round((same.tokens + h.tokens) * 10 ** same.dec) / 10 ** same.dec;
    same.cost += h.cost;
    same.edgeUsd = (same.edgeUsd ?? 0) + (h.edgeUsd ?? 0);
    if (h.worstIssuer) same.worstIssuer = h.worstIssuer;
    same.at = Date.now();
  } else all.push({ ...h, id: `${h.symbol}-${h.issuer}`, at: Date.now() });
  writeHoldings(all);
}
export function reduceHolding(id: string, sold: number) {
  writeHoldings(
    readHoldings()
      .map((h) => {
        if (h.id !== id) return h;
        const remaining = Math.max(0, Math.round((h.tokens - sold) * 10 ** h.dec)) / 10 ** h.dec;
        return { ...h, cost: h.cost * remaining / h.tokens, edgeUsd: h.edgeUsd != null ? h.edgeUsd * remaining / h.tokens : undefined, tokens: remaining };
      })
      .filter((h) => h.tokens > 0),
  );
}
export function useHoldings() {
  const market = useMarket();
  const [h, setH] = useState(readHoldings);
  useEffect(() => {
    const on = () => setH(readHoldings());
    addEventListener("ww:holdings", on);
    addEventListener("storage", on);
    return () => {
      removeEventListener("ww:holdings", on);
      removeEventListener("storage", on);
    };
  }, []);
  return h.map(item => {
    const units = market.stocks.flatMap(s => s.versions).find(v => v.mint === item.mint)?.units;
    let multiplier = 1;
    try { multiplier = unitScale(units!); } catch { /* Invalid metadata must not authorize a sell. */ }
    return { ...item, units, multiplier, tokens: item.tokens * multiplier };
  });
}
export { quoteSell };
