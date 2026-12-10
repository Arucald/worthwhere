import { useEffect, useState } from "react";
import type { Stock } from "./marketData";

/**
 * The real US stock price a token quote is compared with.
 * - Market open: trade.xyz's oracle price on Hyperliquid, read live from the browser (it follows the exchange price;
 *   checked against Yahoo's Nasdaq/NYSE price within 0.1% on Dec 10, 2026). SPY and QQQ have no such feed and use the hourly price.
 * - Market closed: the last regular-session price from Yahoo, collected by the hourly refresh.
 * Only used to tell a buyer whether a token is priced above the stock. Ranking still uses the reference price.
 */
export type StockPrice = { px: number; at: number; kind: "live" | "hourly" | "close"; venue: string };

const HL = "https://api.hyperliquid.xyz/info";
let oracle: { at: number; data: Promise<Map<string, number> | null> } | null = null;

function oraclePrices(): Promise<Map<string, number> | null> {
  if (oracle && Date.now() - oracle.at < 15000) return oracle.data;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  const data = fetch(HL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "metaAndAssetCtxs", dex: "xyz" }), signal: ctl.signal })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: any) => {
      if (!Array.isArray(j) || !Array.isArray(j[0]?.universe) || !Array.isArray(j[1])) return null;
      const m = new Map<string, number>();
      j[0].universe.forEach((u: any, i: number) => {
        const px = Number(j[1][i]?.oraclePx);
        if (typeof u?.name === "string" && Number.isFinite(px) && px > 0) m.set(u.name.replace(/^xyz:/, ""), px);
      });
      return m;
    })
    .catch(() => null)
    .finally(() => clearTimeout(t));
  oracle = { at: Date.now(), data };
  return data;
}

/** Regular US session, Monday to Friday 9:30–16:00 New York time. Exchange holidays are not known here. */
export function usMarketOpen(now = Date.now()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date(now)).map((x) => [x.type, x.value]),
  );
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  const min = (Number(p.hour) % 24) * 60 + Number(p.minute);
  return min >= 570 && min < 960;
}

export function venueName(exchange: string | undefined, en: boolean) {
  if (!exchange) return en ? "the US market" : "美股";
  if (/nasdaq/i.test(exchange)) return en ? "Nasdaq" : "纳斯达克";
  if (/nyse/i.test(exchange)) return en ? "NYSE" : "纽交所";
  return exchange;
}

export function useStockPrice(s: Stock): StockPrice | null {
  const hourly = s.stock && Number.isFinite(s.stock.px) && s.stock.px > 0 && Number.isFinite(Date.parse(s.stock.at))
    ? { px: s.stock.px, at: Date.parse(s.stock.at), venue: s.stock.exchange ?? "" }
    : null;
  const open = usMarketOpen();
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    setLive(null);
    if (!open) return;
    const ask = () => oraclePrices().then((m) => { if (!off) setLive(m?.get(s.tic) ?? null); });
    ask();
    const id = setInterval(ask, 20000);
    return () => { off = true; clearInterval(id); };
  }, [s.tic, open]);
  if (open && live && (!hourly || Math.abs(live / hourly.px - 1) < 0.05)) return { px: live, at: Date.now(), kind: "live", venue: hourly?.venue ?? "" };
  if (!hourly) return null;
  return { ...hourly, kind: open ? "hourly" : "close" };
}
