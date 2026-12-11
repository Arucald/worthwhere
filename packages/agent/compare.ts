/**
 * Worthwhere for agents: one call answers "which official token, through which venue, and what to avoid" for a
 * US stock on Solana. Keyless and free: it asks Jupiter directly (aggregate route plus each Solana venue where the
 * token has a real pool) and reads the token list and pools from the site's hourly data (CoinGecko onchain).
 * The same function runs in the browser (the site's "Try it"), in the MCP server and in the CLI.
 */
import { quoteBuy, rankQuotes, RESTRICTED, USDC, assertUnitsTradable, type Quote } from "../quotes/src/index";

export const MARKET_URL = "https://arucald.github.io/worthwhere/data/market.json";
const SWAP_HOSTS = ["https://lite-api.jup.ag/swap/v1/quote", "https://api.jup.ag/swap/v1/quote"];
export const MIN_USDC = 10, MAX_USDC = 100000;

type Pool = { dex: string; name: string; jup: string | null; liq: number };
type Version = { iss: string; sym: string; mint: string; dec: number; units?: any; pools?: Pool[] };
type Stock = { tic: string; en: string; cn: string; ref: number | null; stock?: { px: number; at: string } | null; versions: Version[] };
export type Market = { asOf: string; stocks: Stock[] };
export type Options = { market?: Market; marketUrl?: string; fetchImpl?: typeof fetch; venuesPerToken?: number; timeoutMs?: number };

export type QuoteCell = { issuer: string; token: string; venue: string; tokens: number; recommended: boolean; note?: string };
export type CompareResult = {
  symbol: string;
  name: string;
  amount_usdc: number;
  as_of: string;
  stock_price_usd: number | null;
  stock_price_source: string;
  best: (QuoteCell & { mint: string; price_usd: number; vs_stock_pct: number | null; sell_back_loss_pct: number | null }) | null;
  avoid: (QuoteCell & { gives_less_usd: number }) | null;
  quotes: QuoteCell[];
  official_mints: { issuer: string; token: string; mint: string }[];
  sources: string;
};

export async function loadMarket(o: Options = {}): Promise<Market> {
  if (o.market) return o.market;
  const f = o.fetchImpl ?? fetch;
  const r = await f(o.marketUrl ?? MARKET_URL);
  if (!r.ok) throw new Error(`market data answered ${r.status}`);
  return (await r.json()) as Market;
}

/** Stocks and their official Solana tokens, as the agent can ask for them. */
export async function listStocks(o: Options = {}) {
  const m = await loadMarket(o);
  return m.stocks.map((s) => ({
    symbol: s.tic,
    name: s.en,
    tokens: s.versions.filter((v) => !RESTRICTED.has(v.iss)).map((v) => ({ issuer: v.iss, token: v.sym, mint: v.mint, venues: (v.pools ?? []).map((p) => p.name) })),
  }));
}

async function venueQuote(f: typeof fetch, mint: string, label: string, raw: bigint, timeoutMs: number) {
  for (const host of SWAP_HOSTS) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await f(`${host}?inputMint=${USDC}&outputMint=${mint}&amount=${raw}&slippageBps=50&dexes=${encodeURIComponent(label)}`, { signal: ctl.signal });
      if (!r.ok) continue;
      const j: any = await r.json();
      if (/^\d+$/.test(String(j?.outAmount)) && String(j?.inAmount) === String(raw)) return Number(j.outAmount);
      return null;
    } catch {
      // try the next host
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

export async function compare(symbol: string, amountUsdc: number, o: Options = {}): Promise<CompareResult> {
  const f = o.fetchImpl ?? fetch, timeoutMs = o.timeoutMs ?? 8000, perToken = o.venuesPerToken ?? 4;
  const amount = Math.round(Number(amountUsdc) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_USDC || amount > MAX_USDC) throw new Error(`amount_usdc must be between ${MIN_USDC} and ${MAX_USDC}`);
  const m = await loadMarket(o);
  const s = m.stocks.find((x) => x.tic.toUpperCase() === String(symbol).trim().toUpperCase());
  if (!s) throw new Error(`unknown symbol ${symbol}; supported: ${m.stocks.map((x) => x.tic).join(", ")}`);
  const ref = s.stock?.px && s.stock.px > 0 ? s.stock.px : s.ref;
  const open = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const raw = BigInt(Math.round(amount * 1e6));

  // Jupiter's own best route per issuer (aggregator incl. market makers), with the sell-back quote for the checks.
  const agg = await Promise.all(open.map(async (v) => {
    try { return await quoteBuy({ iss: v.iss, mint: v.mint, dec: v.dec, units: v.units }, amount, { fetchImpl: f, timeoutMs }); } catch { return null; }
  }));
  const quotes: Quote[] = agg.flatMap((q) => q ? [{ issuer: q.issuer, mint: q.mint, price: q.price, shares: q.tokens, amount, roundTripPct: q.roundTripPct, reference: ref, evidence: "live" as const, method: q.buy.router, asOf: new Date().toISOString() }] : []);
  const ranked = rankQuotes(quotes);
  const okIssuer = new Map(ranked.rows.map((r) => [r.issuer, r]));

  // Each Solana venue where the token has a real pool, asked on its own.
  const plan = open.flatMap((v) => (v.pools ?? []).filter((p) => p.jup).slice(0, perToken).map((p) => ({ v, p })));
  const venueTokens = await Promise.all(plan.map(async ({ v, p }) => {
    let mult = 1;
    try { mult = v.units ? assertUnitsTradable(v.units) : 1; } catch { return null; }
    const out = await venueQuote(f, v.mint, p.jup!, raw, timeoutMs);
    return out && out > 0 ? (out / 10 ** v.dec) * mult : null;
  }));

  const sym = (iss: string) => open.find((v) => v.iss === iss)?.sym ?? s.tic;
  const cells: QuoteCell[] = [
    ...agg.flatMap((q) => q ? [{ issuer: q.issuer, token: sym(q.issuer), venue: q.buy.router === "jupiterz" ? "Jupiter market makers" : "Jupiter routing", tokens: q.tokens, recommended: !!okIssuer.get(q.issuer)?.eligible, note: okIssuer.get(q.issuer)?.reason ?? undefined }] : []),
    ...plan.flatMap(({ v, p }, i) => venueTokens[i] ? [{ issuer: v.iss, token: v.sym, venue: p.name, tokens: venueTokens[i]!, recommended: !!okIssuer.get(v.iss)?.eligible, note: okIssuer.get(v.iss)?.reason ?? undefined }] : []),
  ].sort((a, b) => b.tokens - a.tokens);

  const bestIssuer = ranked.best;
  const bestCell = bestIssuer ? cells.filter((c) => c.issuer === bestIssuer.issuer).sort((a, b) => b.tokens - a.tokens)[0] : null;
  const worstCell = cells.length ? cells[cells.length - 1] : null;
  const px = ref ?? bestIssuer?.price ?? 0;
  const edge = bestCell && worstCell && worstCell !== bestCell ? (bestCell.tokens - worstCell.tokens) * px : 0;
  const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
  return {
    symbol: s.tic,
    name: s.en,
    amount_usdc: amount,
    as_of: new Date().toISOString(),
    stock_price_usd: ref ?? null,
    stock_price_source: s.stock?.px ? `listed stock, last regular session (${s.stock.at})` : "CoinGecko reference price",
    best: bestCell && bestIssuer ? {
      ...bestCell, tokens: round(bestCell.tokens), mint: bestIssuer.mint, price_usd: round(amount / bestCell.tokens, 4),
      vs_stock_pct: ref ? round((amount / bestCell.tokens / ref - 1) * 100, 2) : null,
      sell_back_loss_pct: bestIssuer.roundTripPct == null ? null : round(bestIssuer.roundTripPct, 2),
    } : null,
    avoid: worstCell && bestCell && worstCell !== bestCell && edge >= 0.01 ? { ...worstCell, tokens: round(worstCell.tokens), gives_less_usd: round(edge, 2) } : null,
    quotes: cells.map((c) => ({ ...c, tokens: round(c.tokens) })),
    official_mints: open.map((v) => ({ issuer: v.iss, token: v.sym, mint: v.mint })),
    sources: "Live quotes from Jupiter; token list and Solana pools from CoinGecko onchain data via Worthwhere (hourly). Quotes, not fills; not financial advice.",
  };
}
