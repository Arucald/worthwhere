/**
 * Builds apps/web/public/data/market.json from CoinGecko (Pro key, server side only) and Jupiter.
 * Runs hourly in GitHub Actions. The key comes from the COINGECKO_API_KEY secret and is never written anywhere.
 *
 *   COINGECKO_API_KEY=... pnpm refresh
 *
 * OFFLINE_DIR=/path/to/saved/responses makes it read saved JSON instead of calling the network (used for tests).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { quoteBuy, DECIMALS, RESTRICTED, LIMITS, classify, rankQuotes, type Quote } from "../packages/quotes/src/index";

import { refreshMintUnits } from "../packages/quotes/src/mint-refresh";

const root = process.env.REPO_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const registry = JSON.parse(readFileSync(join(root, "demo-data/stocks.json"), "utf8")) as Registry;
const OUT = process.env.OUT_FILE ?? join(root, "apps/web/public/data/market.json");
const KEY = (process.env.COINGECKO_API_KEY ?? "").trim();
const OFFLINE = process.env.OFFLINE_DIR;
const CG = "https://pro-api.coingecko.com/api/v3";
const BUCKETS = [1000, 10000, 50000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Registry = {
  stocks: {
    id: string;
    tic: string;
    cn: string;
    en: string;
    versions: { iss: string; sym: string; mint: string; logo: string | null; dec?: number }[];
  }[];
};

async function cg(path: string): Promise<any> {
  if (OFFLINE) {
    const f = join(OFFLINE, "cg", path.replace(/[^a-z0-9]+/gi, "_") + ".json");
    if (!existsSync(f)) return null;
    return JSON.parse(readFileSync(f, "utf8"));
  }
  if (!KEY) throw new Error("COINGECKO_API_KEY is not set");
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(CG + path, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (res.status === 429) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko ${path.split("?")[0]} answered ${res.status}`);
    return res.json();
  }
  throw new Error(`CoinGecko ${path.split("?")[0]} kept rate-limiting`);
}

const SOLANA_DEX = ["Raydium", "Meteora", "Orca", "Byreal", "Phoenix", "Lifinity", "Manifest", "Hadron", "GoonFi", "BisonFi", "Jupiter", "Scorch", "ZeroFi", "Solfi", "Tessera"];
const ROBINHOOD_DEX = ["Rialto", "Arcus", "Up V3", "Pons", "Long.xyz", "Alandale", "GIGA", "Robinhood"];
export function venueKind(name: string): { kind: "cex" | "dex" | "issuer"; chain: string | null } {
  if (name === "Ondo Stocks") return { kind: "issuer", chain: null };
  if (SOLANA_DEX.some((k) => name.includes(k))) return { kind: "dex", chain: "Solana" };
  if (name.includes("(Base)") || name.startsWith("Aerodrome")) return { kind: "dex", chain: "Base" };
  if (ROBINHOOD_DEX.some((k) => name.includes(k))) return { kind: "dex", chain: "Robinhood Chain" };
  if (name.includes("(BSC)") || name.startsWith("PancakeSwap") || name === "Aster") return { kind: "dex", chain: "BNB Chain" };
  const m = name.match(/\(([^)]+)\)/);
  if (m && !["CLMM", "DLMM", "Futures", "Spot", "CL"].includes(m[1])) return { kind: "dex", chain: m[1] };
  if (/uniswap|curve|sushi|balancer/i.test(name)) return { kind: "dex", chain: "Ethereum" };
  return { kind: "cex", chain: null };
}
export function issuerOf(coinId: string): string {
  const id = coinId.toLowerCase();
  if (id.includes("xstock")) return "xStocks";
  if (id.includes("bstock")) return "bStocks";
  if (id.includes("coinbase-tokenized")) return "Coinbase";
  if (id.includes("robinhood-token")) return "Robinhood";
  if (id.includes("rstock")) return "rStock";
  if (id.includes("ondo")) return "Ondo";
  if (id.includes("backpack")) return "Backpack";
  if (id.includes("securitize")) return "Securitize";
  if (id.includes("dinari") || id.includes("dshare")) return "Dinari";
  return "Other";
}
const venueLabel = (name: string) =>
  name.replace(/\s*\((Base|BSC|Robinhood|CLMM|DLMM|CL|Solana)\)/g, "").replace("Aero Slipstream", "Aerodrome").replace(/^Aerodrome Slipstream \d+$/, "Aerodrome").trim();
/** Readable quote currency; DEX tickers often give a contract address as the target. */
const KNOWN_QUOTES: Record<string, string> = { "usd-coin": "USDC", tether: "USDT", solana: "SOL", "wrapped-solana": "SOL", ethereum: "ETH", weth: "ETH" };
const quoteOf = (x: any) =>
  /^[A-Z0-9]{2,10}$/i.test(String(x.target ?? "")) ? String(x.target).toUpperCase() : (KNOWN_QUOTES[x.target_coin_id] ?? "");
const median = (xs: number[]) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

async function pages(path: string, max: number, per = 250) {
  const all: any[] = [];
  for (let p = 1; p <= max; p++) {
    const j = await cg(`${path}${path.includes("?") ? "&" : "?"}per_page=${per}&page=${p}`);
    const list = Array.isArray(j) ? j : (j?.tickers ?? []);
    all.push(...list);
    if (list.length < per) break;
  }
  return all;
}

/** Last regular-session price of each listed stock, from Yahoo's public chart service. Missing on any error. */
async function stockPrices(tics: string[]) {
  const out = new Map<string, { px: number; at: string; exchange: string }>();
  if (OFFLINE) return out;
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v7/finance/spark?symbols=${tics.join(",")}&range=1d&interval=5m`, {
      headers: { "user-agent": "Mozilla/5.0 (worthwhere refresh)" },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j: any = await r.json();
    for (const x of j?.spark?.result ?? []) {
      const m = x?.response?.[0]?.meta;
      const px = Number(m?.regularMarketPrice), t = Number(m?.regularMarketTime);
      if (typeof x?.symbol === "string" && px > 0 && t > 0) out.set(x.symbol, { px, at: new Date(t * 1000).toISOString(), exchange: String(m.fullExchangeName ?? m.exchangeName ?? "") });
    }
  } catch (e: any) {
    console.warn("stock prices unavailable:", e?.message);
  }
  return out;
}


/* ---------- Solana pools (CoinGecko onchain) ---------- */
/** CoinGecko onchain dex id → display name and the label Jupiter uses to restrict a quote to that venue. */
export const SOLANA_VENUES: Record<string, { name: string; jup: string | null }> = {
  "raydium-clmm": { name: "Raydium CLMM", jup: "Raydium CLMM" },
  raydium: { name: "Raydium", jup: "Raydium" },
  "raydium-cp": { name: "Raydium CP", jup: "Raydium CP" },
  orca: { name: "Orca", jup: "Whirlpool" },
  meteora: { name: "Meteora DLMM", jup: "Meteora DLMM" },
  "meteora-damm-v2": { name: "Meteora DAMM", jup: "Meteora DAMM v2" },
  "meteora-damm": { name: "Meteora", jup: "Meteora" },
  pumpswap: { name: "PumpSwap", jup: "Pump.fun Amm" },
  byreal: { name: "Byreal", jup: "Byreal" },
  hadron: { name: "Hadron", jup: "Hadron" },
  manifest: { name: "Manifest", jup: "Manifest" },
  solfi: { name: "SolFi", jup: "SolFi V2" },
  humidifi: { name: "HumidiFi", jup: "HumidiFi" },
  tessera: { name: "Tessera", jup: "TesseraV" },
  stabble: { name: "Stabble", jup: "Stabble Weighted Swap" },
  zerofi: { name: "ZeroFi", jup: "ZeroFi" },
  "pancakeswap-v3-solana": { name: "PancakeSwap", jup: "PancakeSwap" },
  "meteora-dlmm": { name: "Meteora DLMM", jup: "Meteora DLMM" },
};
/** Pools against these count as places to buy with dollars; pools against meme tokens do not. */
const CASH_SIDE = new Set([
  "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "solana_Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "solana_So11111111111111111111111111111111111111112", // SOL
]);
/** Pools under this much liquidity are dust and are not compared. */
export const MIN_POOL_LIQ = 10000;
type DexRow = { dex: string; name: string; jup: string | null; liq: number; vol: number; px: number; chg: number | null; pools: number; top: string };
async function solanaPools(mint: string): Promise<{ venues: DexRow[]; spark: number[] | null }> {
  const j = await cg(`/onchain/networks/solana/tokens/${mint}/pools?page=1`);
  const me = "solana_" + mint;
  const by = new Map<string, DexRow & { topLiq: number; pv: number; pvv?: number }>();
  for (const p of j?.data ?? []) {
    const a = p?.attributes ?? {}, rel = p?.relationships ?? {};
    const base = rel.base_token?.data?.id, quote = rel.quote_token?.data?.id, dex = String(rel.dex?.data?.id ?? "");
    const mine = base === me ? "base" : quote === me ? "quote" : null;
    if (!mine || !CASH_SIDE.has(mine === "base" ? quote : base)) continue;
    const liq = Number(a.reserve_in_usd), vol = Number(a.volume_usd?.h24 ?? 0);
    const px = Number(mine === "base" ? a.base_token_price_usd : a.quote_token_price_usd);
    if (!(liq >= MIN_POOL_LIQ) || !(px > 0)) continue;
    const v = SOLANA_VENUES[dex] ?? { name: dex.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), jup: null };
    const chg = mine === "base" && Number.isFinite(Number(a.price_change_percentage?.h24)) ? Number(a.price_change_percentage.h24) : null;
    const row = by.get(dex) ?? { dex, name: v.name, jup: v.jup, liq: 0, vol: 0, px: 0, pv: 0, chg: null, pools: 0, top: "", topLiq: 0 };
    row.liq += liq; row.vol += Number.isFinite(vol) ? vol : 0; row.pv += px * liq; row.pvv = (row.pvv ?? 0) + px * (Number.isFinite(vol) ? vol : 0); row.pools += 1;
    if (liq > row.topLiq) { row.topLiq = liq; row.top = String(a.address ?? ""); row.chg = chg; }
    by.set(dex, row);
  }
  // A pool's price counts by what actually traded there; a deep pool nobody trades in can hold a stale price.
  const venues = [...by.values()].map(({ topLiq, pv, pvv, ...r }) => ({ ...r, px: r.vol > 0 && pvv ? pvv / r.vol : pv / r.liq })).sort((a, b) => b.liq - a.liq);
  let spark: number[] | null = null;
  if (venues[0]?.top) {
    try {
      const o = await cg(`/onchain/networks/solana/pools/${venues[0].top}/ohlcv/hour?aggregate=1&limit=24&currency=usd&token=${mint}`);
      const list: any[] = o?.data?.attributes?.ohlcv_list ?? [];
      const closes = list.map((x) => Number(x?.[4])).filter((x) => x > 0).reverse();
      spark = closes.length >= 6 ? closes : null;
    } catch (e: any) {
      console.warn(`ohlcv ${mint.slice(0, 6)}: ${e?.message}`);
    }
  }
  return { venues, spark };
}

async function main() {
  const startedAt = new Date().toISOString();
  // 1. Every stock and ETF token CoinGecko tracks.
  const rwas = (await pages("/rwas/markets?vs_currency=usd", 20)).filter((r) => ["stock", "etf"].includes(r.asset_type));
  const rwaById = new Map(rwas.map((r) => [r.id, r]));
  // 2. Perpetuals, for the reference price and perp volume.
  const derivatives: any[] = (await cg("/derivatives")) ?? [];
  // 3. Token-level volume, for the issuer board.
  const tokens = await pages("/coins/markets?vs_currency=usd&category=tokenized-stock&order=volume_desc", 4);

  const cexAgg = new Map<string, { vol: number; spreads: number[] }>();
  const chainAgg = new Map<string, { vol: number; dex: Map<string, number> }>();
  const stocks = [];
  for (const s of registry.stocks) {
    // 4. Every venue for this stock, all pages.
    const tk = (await pages(`/rwas/${s.id}/tickers?`, 5, 100)).filter(
      (x) => !x.is_stale && !x.is_anomaly && x.converted_volume?.usd > 0 && x.converted_last?.usd > 0,
    );
    const mid = median(tk.map((x) => x.converted_last.usd)) ?? 0;
    const clean = tk.filter((x) => mid && Math.abs(x.converted_last.usd / mid - 1) < 0.05);
    // Pools on the same venue, token and quote asset are separate records; they are summed and counted, never guessed apart.
    const venues = new Map<string, any>();
    for (const x of clean) {
      const key = [x.market.identifier, x.coin_id, x.target].join("|");
      const k = venueKind(x.market.name);
      const v = venues.get(key) ?? { venue: venueLabel(x.market.name), kind: k.kind, chain: k.chain, token: issuerOf(x.coin_id), quote: quoteOf(x), vol: 0, pv: 0, spreads: [] as number[], pools: 0, url: null as string | null };
      v.vol += x.converted_volume.usd;
      v.pv += x.converted_volume.usd * x.converted_last.usd;
      if (Number.isFinite(x.bid_ask_spread_percentage) && x.bid_ask_spread_percentage > 0) v.spreads.push(x.bid_ask_spread_percentage);
      v.pools += 1;
      v.url = v.pools === 1 ? (x.trade_url ?? null) : null;
      venues.set(key, v);
      if (k.kind === "cex") {
        const c = cexAgg.get(x.market.name) ?? { vol: 0, spreads: [] };
        c.vol += x.converted_volume.usd;
        if (x.bid_ask_spread_percentage > 0) c.spreads.push(x.bid_ask_spread_percentage);
        cexAgg.set(x.market.name, c);
      } else if (k.kind === "dex" && k.chain) {
        const c = chainAgg.get(k.chain) ?? { vol: 0, dex: new Map() };
        c.vol += x.converted_volume.usd;
        const d = venueLabel(x.market.name).replace(/ V\d.*$/, "");
        c.dex.set(d, (c.dex.get(d) ?? 0) + x.converted_volume.usd);
        chainAgg.set(k.chain, c);
      }
    }
    const perps = derivatives.filter((d) => d.rwa_id === s.id && d.contract_type === "perpetual" && Number(d.price) > 0 && d.volume_24h > 0);
    const perpVol = perps.reduce((a, d) => a + d.volume_24h, 0);
    const refPerps = perpVol ? perps.reduce((a, d) => a + Number(d.price) * d.volume_24h, 0) / perpVol : null;
    const rwa = rwaById.get(s.id);
    const ref = refPerps ?? rwa?.tokenized_market_data?.current_price ?? null;
    const spot = clean.reduce((a, x) => a + x.converted_volume.usd, 0);
    stocks.push({
      id: s.id, tic: s.tic, cn: s.cn, en: s.en,
      ref, refSource: refPerps ? "perps" : ref ? "coingecko" : null, refVenues: perps.map((d) => d.market.replace(/ \(Futures\)| Futures/, "")),
      spot, perp: perpVol,
      venues: [...venues.values()].map((v) => ({ venue: v.venue, kind: v.kind, chain: v.chain, token: v.token, quote: v.quote || undefined, px: v.pv / v.vol, vol: v.vol, spread: median(v.spreads), pools: v.pools, url: v.url })).sort((a, b) => b.vol - a.vol),
      versions: [] as any[],
      gap10k: null as any,
      stock: null as { px: number; at: string; exchange: string } | null,
    });
  }

  // 5. Jupiter buckets for every Solana version: buy at $1K / $10K / $50K, and selling the same tokens straight back.
  const allMints = registry.stocks.flatMap((s) => s.versions.map((v) => v.mint));
  // Exact precision and multipliers come from mint accounts, not another optional provider request.
  const metadata = OFFLINE ? { units: new Map(), warnings: [] } : await refreshMintUnits(allMints);
  const units = metadata.units;
  for (const warning of metadata.warnings) console.warn(warning);
  const quotesAsOf = new Date().toISOString();
  const listed = await stockPrices(registry.stocks.map((s) => s.tic));
  for (const [si, s] of registry.stocks.entries()) stocks[si].stock = listed.get(s.tic) ?? null;
  for (const [si, s] of registry.stocks.entries()) {
    const out = stocks[si];
    for (const v of s.versions) {
      const dec = units.get(v.mint)?.decimals ?? v.dec ?? DECIMALS[v.iss] ?? 6;
      const buy: (number | null)[] = [], rt: (number | null)[] = [];
      for (const usd of BUCKETS) {
        let q = null;
        if (!OFFLINE && units.has(v.mint))
          for (let attempt = 0; attempt < 3 && !q; attempt++) {
            try {
              q = await quoteBuy({ iss: v.iss, mint: v.mint, dec, units: units.get(v.mint) }, usd, { timeoutMs: 8000 });
            } catch (e: any) {
              if (String(e?.message).includes("429")) await sleep(4000);
              else break;
            }
            await sleep(1100);
          }
        buy.push(q ? q.price : null);
        rt.push(q ? q.roundTripPct : null);
      }
      let sol: { venues: DexRow[]; spark: number[] | null } = { venues: [], spark: null };
      try {
        sol = OFFLINE ? sol : await solanaPools(v.mint);
      } catch (e: any) {
        console.warn(`pools ${s.tic}/${v.iss}: ${e?.message}`);
      }
      const liq = sol.venues.reduce((a, r) => a + r.liq, 0);
      out.versions.push({ iss: v.iss, sym: v.sym, mint: v.mint, dec, units: units.get(v.mint), logo: v.logo, buy, rt,
        pools: sol.venues, spark: sol.spark, liq, vol24: sol.venues.reduce((a, r) => a + r.vol, 0),
        px: (() => { const vol = sol.venues.reduce((a, r) => a + r.vol, 0); return vol > 0 ? sol.venues.reduce((a, r) => a + r.px * r.vol, 0) / vol : liq ? sol.venues.reduce((a, r) => a + r.px * r.liq, 0) / liq : null; })(),
        chg24: [...sol.venues].sort((a, b) => b.vol - a.vol)[0]?.chg ?? null });
    }
    // Biggest $10K difference among issuers an ordinary wallet can use, using the same rules as the trade page.
    const qs: Quote[] = out.versions
      .filter((v: any) => v.buy[1])
      .map((v: any) => ({ issuer: v.iss, mint: v.mint, price: v.buy[1], shares: 10000 / v.buy[1], amount: 10000, roundTripPct: v.rt[1], reference: out.ref, evidence: "hourly", method: "", asOf: quotesAsOf }));
    const ok = qs.filter((q) => !classify(q).reason).sort((a, b) => b.shares - a.shares);
    if (ok.length > 1 && out.ref) out.gap10k = { best: ok[0].issuer, worst: ok.at(-1)!.issuer, usd: (ok[0].shares - ok.at(-1)!.shares) * out.ref };
  }

  const tokenRows = tokens.filter((t) => t.total_volume > 0);
  const issuerAgg = new Map<string, number>();
  for (const t of tokenRows) issuerAgg.set(issuerOf(t.id), (issuerAgg.get(issuerOf(t.id)) ?? 0) + t.total_volume);
  const tokenVol = tokenRows.reduce((a, t) => a + t.total_volume, 0);
  const covered = stocks.reduce((a, s) => a + s.spot, 0);
  const cexVol = stocks.reduce((a, s) => a + s.venues.filter((v: any) => v.kind === "cex").reduce((b: number, v: any) => b + v.vol, 0), 0);
  const solVersions = stocks.flatMap((s: any) => s.versions);
  const solana = {
    tokens: solVersions.length,
    liq: solVersions.reduce((a: number, v: any) => a + (v.liq ?? 0), 0),
    vol24: solVersions.reduce((a: number, v: any) => a + (v.vol24 ?? 0), 0),
    venues: [...new Set(solVersions.flatMap((v: any) => (v.pools ?? []).map((p: any) => p.name)))].length,
    pools: solVersions.reduce((a: number, v: any) => a + (v.pools ?? []).reduce((b: number, p: any) => b + p.pools, 0), 0),
  };
  const data = {
    asOf: startedAt,
    solana,
    quotesAsOf,
    mode: OFFLINE ? "snapshot" : "live",
    limits: LIMITS,
    restricted: [...RESTRICTED],
    kpis: {
      tokenCap: rwas.reduce((a, r) => a + (r.tokenized_market_data?.market_cap ?? 0), 0),
      tokenCount: rwas.length,
      tokenVol,
      tokenVolCount: tokenRows.length,
      coveredVol: covered,
      coveredCexShare: covered ? (cexVol / covered) * 100 : null,
      coveredPerp: stocks.reduce((a, s) => a + s.perp, 0),
    },
    stocks,
    cex: [...cexAgg].map(([name, c]) => ({ name, vol: c.vol, spread: median(c.spreads) })).sort((a, b) => b.vol - a.vol).slice(0, 10),
    chains: [...chainAgg].map(([name, c]) => ({ name, vol: c.vol, dex: [...c.dex].sort((a, b) => b[1] - a[1]).slice(0, 2).map((d) => d[0]) })).sort((a, b) => b.vol - a.vol),
    issuers: [...issuerAgg].map(([name, vol]) => ({ name, vol, share: tokenVol ? (vol / tokenVol) * 100 : 0 })).sort((a, b) => b.vol - a.vol),
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(data));
  // A small hourly answer file for agents: per stock and amount, the official token that gives the most and the one to avoid.
  const agent = {
    as_of: quotesAsOf,
    note: "Hourly Jupiter quotes for official Solana tokens only. For a live answer use the MCP tool or packages/agent/compare.ts.",
    stocks: stocks.map((s: any) => ({
      symbol: s.tic,
      name: s.en,
      stock_price_usd: s.stock?.px ?? null,
      amounts: BUCKETS.map((usd, bi) => {
        const qs: Quote[] = s.versions.filter((v: any) => v.buy[bi] && !RESTRICTED.has(v.iss)).map((v: any) => ({
          issuer: v.iss, mint: v.mint, price: v.buy[bi], shares: usd / v.buy[bi], amount: usd, roundTripPct: v.rt[bi],
          reference: s.stock?.px ?? s.ref, evidence: "hourly", method: "", asOf: quotesAsOf }));
        const r = rankQuotes(qs);
        const sym = (iss: string) => s.versions.find((v: any) => v.iss === iss)?.sym;
        return {
          amount_usdc: usd,
          best: r.best ? { issuer: r.best.issuer, token: sym(r.best.issuer), mint: r.best.mint, tokens: +r.best.shares.toFixed(4) } : null,
          avoid: r.worst && !r.close ? { issuer: r.worst.issuer, token: sym(r.worst.issuer), gives_less_usd: +(r.costUsd ?? 0).toFixed(2) } : null,
        };
      }),
    })),
  };
  writeFileSync(join(dirname(OUT), "quotes.json"), JSON.stringify(agent, null, 1));
  const missing = stocks.flatMap((s) => s.versions.filter((v: any) => v.buy.every((b: any) => b === null)).map((v: any) => `${s.tic}/${v.iss}`));
  console.log(`market.json written: ${rwas.length} stocks/ETFs with tokens, ${stocks.length} stocks, ${tokenRows.length} tokens for issuers.${missing.length ? " No Jupiter quotes for " + missing.join(", ") : ""}`);
}
main().catch((e) => {
  console.error("refresh failed:", e.message);
  process.exit(1);
});
