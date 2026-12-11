import { useEffect, useMemo, useState } from "react";
import { USDC, RESTRICTED, assertUnitsTradable } from "../../../packages/quotes/src/index";
import { findStock, type MarketData } from "./marketData";
import type { QuoteRun } from "./live";

/**
 * The issuer × venue grid on the trade page. Each issuer version gets one cell for Jupiter's own best route
 * (its aggregator, including market makers; this is the quote the order would use) and one cell per Solana venue
 * where that token has a real pool (CoinGecko onchain, hourly). Venue cells are live Jupiter quotes restricted
 * to that one venue with `dexes=`, so every number on the grid is a real, current quote for the same dollar amount.
 */
export type Cell = {
  key: string;
  issuer: string;
  mint: string;
  /** Display name: "Jupiter" for the aggregate, else the venue. */
  venue: string;
  kind: "agg" | "pool";
  liq?: number;
  state: "waiting" | "ok" | "failed";
  tokens?: number;
  router?: string;
  route?: string[];
  at?: number;
};
const HOSTS = ["https://lite-api.jup.ag/swap/v1/quote", "https://api.jup.ag/swap/v1/quote"];
let host = 0;
/** Venues asked per token, deepest first; enough to show the spread without hammering the keyless API. */
const PER_TOKEN = 4;

async function venueQuote(mint: string, label: string, raw: bigint, signal: AbortSignal) {
  for (let tries = 0; tries < 2; tries++) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    signal.addEventListener("abort", stop);
    const t = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await fetch(`${HOSTS[host]}?inputMint=${USDC}&outputMint=${mint}&amount=${raw}&slippageBps=50&dexes=${encodeURIComponent(label)}`, { signal: ctl.signal });
      if ([401, 403, 404, 410, 426].includes(r.status) && host === 0) { host = 1; continue; }
      if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1200)); continue; }
      if (!r.ok) return null;
      const j: any = await r.json();
      if (!/^\d+$/.test(String(j?.outAmount)) || BigInt(j.inAmount ?? 0) !== raw) return null;
      return { out: Number(j.outAmount), route: (j.routePlan ?? []).map((p: any) => p?.swapInfo?.label).filter(Boolean) as string[] };
    } catch {
      if (signal.aborted) return null;
    } finally {
      clearTimeout(t);
      signal.removeEventListener("abort", stop);
    }
  }
  return null;
}

/** Live venue cells for one stock and amount. `key` changes only when the person asks again, not on silent refreshes. */
export function useVenueCells(m: MarketData, symbol: string, amount: number | null, key: string, enabled: boolean) {
  const s = findStock(m, symbol);
  const plan = useMemo(() => s.versions.filter((v) => !RESTRICTED.has(v.iss)).flatMap((v) =>
    (v.pools ?? []).filter((p) => p.jup).slice(0, PER_TOKEN).map((p) => ({ v, p }))), [s, m.asOf]);
  const [cells, setCells] = useState<Cell[]>([]);
  useEffect(() => {
    if (!enabled || !amount) { setCells([]); return; }
    const ctl = new AbortController();
    let list: Cell[] = plan.map(({ v, p }) => ({ key: v.iss + "|" + p.dex, issuer: v.iss, mint: v.mint, venue: p.name, kind: "pool", liq: p.liq, state: "waiting" }));
    setCells(list);
    const raw = BigInt(Math.round(amount * 1e6));
    let next = 0;
    const worker = async (lane: number) => {
      await new Promise((ok) => setTimeout(ok, lane * 180));
      while (next < plan.length && !ctl.signal.aborted) {
        const i = next++;
        const { v, p } = plan[i];
        let mult = 1;
        try { mult = v.units ? assertUnitsTradable(v.units) : 1; } catch { mult = NaN; }
        const q = Number.isFinite(mult) ? await venueQuote(v.mint, p.jup!, raw, ctl.signal) : null;
        if (ctl.signal.aborted) return;
        const k = v.iss + "|" + p.dex;
        list = list.map((c) => c.key !== k ? c : q && q.out > 0
          ? { ...c, state: "ok", tokens: (q.out / 10 ** v.dec) * mult, route: q.route, at: Date.now() }
          : { ...c, state: "failed", at: Date.now() });
        setCells(list);
      }
    };
    void Promise.all([0, 1, 2].map(worker));
    return () => ctl.abort();
  }, [key, enabled, plan]);
  return cells;
}

/** Aggregate cells from the main quote run (Jupiter's own best route per issuer). */
export function aggCells(run: QuoteRun | null | undefined): Cell[] {
  if (!run) return [];
  return run.issuers.filter((st) => !(st.state === "failed" && st.why === "restricted")).map((st) => ({
    key: st.issuer + "|agg",
    issuer: st.issuer,
    mint: st.state === "ok" ? st.quote.mint : "",
    venue: "Jupiter",
    kind: "agg" as const,
    state: st.state === "ok" ? "ok" as const : st.state === "waiting" ? "waiting" as const : "failed" as const,
    tokens: st.state === "ok" ? st.quote.tokens : undefined,
    router: st.state === "ok" ? st.quote.buy.router : undefined,
    route: st.state === "ok" ? st.quote.buy.route : undefined,
  }));
}
