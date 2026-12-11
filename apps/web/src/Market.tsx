import React, { useContext, useMemo, useState } from "react";
import { Lang, sp, useTx, cash, usd, big, ago, stamp, useNow, go, setQuery, StockMark, TokenIcon, Spark, Delta, issuerVar, type Route } from "./core";
import { useMarket, type Stock, type Version, type MarketData } from "./marketData";
import { treemap } from "./treemap";

/**
 * The Solana board: every official token of the tracked stocks on Solana, its pools (CoinGecko onchain, hourly),
 * how far its price sits from the real stock, and where it trades. Nothing from other chains or exchanges.
 */
type Row = { s: Stock; v: Version; px: number | null; prem: number | null; viaMM: boolean };
function rowsOf(m: MarketData): Row[] {
  return m.stocks.flatMap((s) => {
    const base = s.stock && s.stock.px > 0 ? s.stock.px : s.ref;
    return s.versions.filter((v) => v.iss !== "Securitize").map((v) => {
      const pool = v.px && v.px > 0 ? v.px : null;
      const mm = !pool && v.buy[1] ? v.buy[1] : null;
      const px = pool ?? mm;
      return { s, v, px, prem: px && base ? (px / base - 1) * 100 : null, viaMM: !pool && !!mm };
    });
  });
}
function totals(m: MarketData, rows: Row[]) {
  if (m.solana) return { ...m.solana, tokens: rows.length };
  const vs = rows.map((r) => r.v);
  return { tokens: vs.length, liq: vs.reduce((a, v) => a + (v.liq ?? 0), 0), vol24: vs.reduce((a, v) => a + (v.vol24 ?? 0), 0),
    venues: new Set(vs.flatMap((v) => (v.pools ?? []).map((p) => p.name))).size, pools: vs.reduce((a, v) => a + (v.pools ?? []).reduce((b, p) => b + p.pools, 0), 0) };
}

export default function Market({ route }: { route: Route }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow();
  const metric = route.q.get("heat") === "prem" ? "prem" : "chg";
  const only = m.stocks.some((s) => s.tic === route.q.get("stock")) ? route.q.get("stock") : null;
  const rows = useMemo(() => rowsOf(m), [m]);
  const t = totals(m, rows);
  const ok = m.settled !== false;
  const set = (p: Record<string, string | undefined>) => (setQuery(p), dispatchEvent(new Event("ww:route")));
  return (
    <main className="board-page">
      <header className="board-top">
        <div>
          <h1>{tx("Solana 美股代币", "US stock tokens on Solana")}</h1>
          <p>{tx(`我们跟踪的 ${m.stocks.length} 只美股在 Solana 上的全部正版代币：在哪些池子成交、价格和正股差多少、过去一天怎么走。`, `Every official Solana token of the ${m.stocks.length} stocks we track: which pools trade it, how far it sits from the real stock, and the last day's move.`)}</p>
        </div>
        <small className={"source" + (m.mode === "live" ? "" : " warn")}>
          {m.mode === "live" ? tx(`CoinGecko 链上数据，${sp(ago(m.asOf, en, now))}更新`, `CoinGecko onchain data, updated ${ago(m.asOf, en, now)}`) : tx(`实时数据没接上，下面是 ${sp(stamp(m.asOf, en))}的旧数据`, `Live data isn't connected; old data from ${stamp(m.asOf, en)}`)}
        </small>
      </header>

      <section className="kpi-strip num" aria-label={tx("Solana 上的总量", "Totals on Solana")}>
        <p><b>{ok ? t.tokens : "—"}</b><span>{tx("个正版代币", "official tokens")}</span></p>
        <p><b>{ok ? big(t.liq, en) : "—"}</b><span>{tx("池子流动性", "pool liquidity")}</span></p>
        <p><b>{ok ? big(t.vol24, en) : "—"}</b><span>{tx("24 小时池子成交", "24h pool volume")}</span></p>
        <p><b>{ok ? t.venues : "—"}</b><span>{tx("个交易场所", "venues")}</span></p>
        <p><b>{ok ? t.pools : "—"}</b><span>{tx("个池子", "pools")}</span></p>
      </section>

      {ok && <Heatmap rows={rows} metric={metric} onMetric={(x) => set({ heat: x === "chg" ? undefined : x })} />}

      {ok && (
        <section className="card board-table">
          <div className="section-heading">
            <h2>{only ? tx(`${only} 的全部代币和池子`, `All ${only} tokens and pools`) : tx("全部代币", "All tokens")}</h2>
            {only ? <button className="small" onClick={() => set({ stock: undefined })}>{tx("看全部", "Show all")}</button> : <small className="source">{tx("价格按各池子 24 小时成交加权；Ondo 没有池子，取 Jupiter 做市商报价", "Price is weighted by each pool's 24h volume; Ondo has no pools, so its Jupiter market-maker quote is used")}</small>}
          </div>
          <TokenTable rows={only ? rows.filter((r) => r.s.tic === only) : rows} expand={!!only} />
        </section>
      )}

      <p className="board-foot">
        {tx("只统计 Solana：交易所和其他链上的成交不在这里。池子只算以 USDC、USDT 或 SOL 计价、流动性 $1 万以上的。“比正股”在美股开盘时对照最新价，休市时对照上一个收盘价，所以周末和夜里出现的差距，有一部分是正股还没开盘。",
          "Solana only: exchanges and other chains are not counted. Pools priced in USDC, USDT or SOL with $10K+ liquidity. “Vs the stock” uses the latest price while US markets are open and the last close otherwise, so part of an overnight or weekend gap is the stock not having traded yet.")}
      </p>
    </main>
  );
}

function heatColor(v: number | null, metric: "chg" | "prem") {
  if (v == null) return "var(--surface-sunk)";
  const cap = metric === "chg" ? 5 : 3;
  // For price change, up is green. For the premium over the stock, pricier is red (you pay more), cheaper is green.
  const good = metric === "chg" ? v >= 0 : v <= 0;
  const k = Math.min(1, Math.abs(v) / cap);
  return `color-mix(in srgb, ${good ? "#18c483" : "#f0444f"} ${Math.round(30 + k * 62)}%, #121620)`;
}

function Heatmap({ rows, metric, onMetric }: { rows: Row[]; metric: "chg" | "prem"; onMetric: (x: "chg" | "prem") => void }) {
  const tx = useTx();
  const W = 1000, H = 420;
  const tiles = treemap(rows.filter((r) => (r.v.vol24 ?? 0) > 0 || (r.v.liq ?? 0) > 0).map((r) => ({ item: r, weight: Math.max(r.v.vol24 ?? 0, (r.v.liq ?? 0) * 0.1, 1) })), 0, 0, W, H);
  return (
    <section className="card heat">
      <div className="section-heading">
        <h2>{tx("热力图", "Heatmap")}</h2>
        <div className="seg quiet" role="radiogroup" aria-label={tx("颜色表示", "Colour shows")}>
          <button role="radio" aria-checked={metric === "chg"} onClick={() => onMetric("chg")}>{tx("24 小时涨跌", "24h change")}</button>
          <button role="radio" aria-checked={metric === "prem"} onClick={() => onMetric("prem")}>{tx("比正股贵多少", "Vs the stock")}</button>
        </div>
      </div>
      <div className="heat-box" style={{ aspectRatio: `${W} / ${H}` }}>
        {tiles.map(({ item: r, x, y, w, h }) => {
          const v = metric === "chg" ? r.v.chg24 ?? null : r.prem;
          const big = w > 90 && h > 54, mid = w > 52 && h > 30;
          return (
            <button key={r.v.mint} className="tile" title={`${r.v.sym} · ${r.v.iss} · ${v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(2) + "%"}`}
              style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%`, background: heatColor(v, metric) }}
              onClick={() => go("/trade", { symbol: r.s.tic, amount: 10000 })}>
              {mid && <b className="num" style={{ fontSize: big ? Math.min(22, Math.max(13, w / 9)) : 11 }}>{r.v.sym}</b>}
              {mid && <span className="num">{v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(big ? 2 : 1) + "%"}</span>}
              {big && <small>{r.v.iss}</small>}
            </button>
          );
        })}
      </div>
      <p className="heat-legend source">
        {metric === "chg"
          ? tx("方块大小是过去 24 小时在 Solana 池子里的成交额，颜色是 24 小时涨跌：绿涨红跌。点一块去比价。", "Size is 24h Solana pool volume; colour is the 24h change, green up, red down. Click a tile to compare.")
          : tx("方块大小是过去 24 小时在 Solana 池子里的成交额，颜色是代币比正股贵多少：红色表示买贵了，绿色表示比正股便宜。点一块去比价。", "Size is 24h Solana pool volume; colour is how far the token sits from the stock: red is pricier than the stock, green is cheaper. Click a tile to compare.")}
      </p>
    </section>
  );
}

function TokenTable({ rows, expand }: { rows: Row[]; expand: boolean }) {
  const tx = useTx(), en = useContext(Lang);
  const [sort, setSort] = useState<"vol" | "prem" | "chg">("vol");
  const order = [...new Set(rows.map((r) => r.s))].sort((a, b) => {
    const val = (s: Stock) => {
      const rs = rows.filter((r) => r.s === s);
      if (sort === "vol") return -rs.reduce((x, r) => x + (r.v.vol24 ?? 0), 0);
      if (sort === "prem") return -Math.max(...rs.map((r) => Math.abs(r.prem ?? 0)));
      return Math.min(...rs.map((r) => r.v.chg24 ?? 99));
    };
    return val(a) - val(b);
  });
  const th = (k: typeof sort, label: string) => (
    <th className="n"><button className={"sort" + (sort === k ? " on" : "")} onClick={() => setSort(k)}>{label}</button></th>
  );
  return (
    <div className="table-wrap">
      <table className="tok-table">
        <thead>
          <tr>
            <th>{tx("代币", "Token")}</th>
            <th className="n">{tx("价格", "Price")}</th>
            {th("prem", tx("比正股", "Vs stock"))}
            {th("chg", tx("24 小时", "24h"))}
            <th>{tx("24 小时走势", "Last 24h")}</th>
            <th className="n">{tx("流动性", "Liquidity")}</th>
            {th("vol", tx("24 小时成交", "24h volume"))}
            <th>{tx("在哪儿成交", "Where it trades")}</th>
            <th />
          </tr>
        </thead>
        {order.map((s) => {
          const rs = rows.filter((r) => r.s === s).sort((a, b) => (b.v.liq ?? 0) - (a.v.liq ?? 0));
          return (
            <tbody key={s.tic}>
              <tr className="stock-row">
                <th colSpan={9} scope="rowgroup">
                  <span className="stock-cell"><StockMark tic={s.tic} size={24} /><b className="num">{s.tic}</b><small>{en ? s.en : s.cn}</small>
                    {s.stock?.px ? <small className="num">{tx(`正股 ${cash(s.stock.px, 2)}`, `Stock ${cash(s.stock.px, 2)}`)}</small> : null}</span>
                </th>
              </tr>
              {rs.map((r) => (
                <React.Fragment key={r.v.mint}>
                  <tr style={issuerVar(r.v.iss)}>
                    <td><span className="tok-cell"><TokenIcon mint={r.v.mint} issuer={r.v.iss} size={26} /><span><b className="num">{r.v.sym}</b><small>{r.v.iss}</small></span></span></td>
                    <td className="n num">{r.px ? cash(r.px, 2) : "—"}{r.viaMM && <small className="mm">{tx("做市商", "MM")}</small>}</td>
                    <td className="n"><Delta v={r.prem} invert signed /></td>
                    <td className="n"><Delta v={r.v.chg24} /></td>
                    <td><Spark data={r.v.spark} /></td>
                    <td className="n num">{r.v.liq ? big(r.v.liq, en) : "—"}</td>
                    <td className="n num">{r.v.vol24 ? big(r.v.vol24, en) : "—"}</td>
                    <td><span className="venues">{(r.v.pools ?? []).length ? (r.v.pools ?? []).slice(0, 4).map((p) => <i key={p.dex}>{p.name}</i>) : <i className="mm">{tx("Jupiter 做市商", "Jupiter market makers")}</i>}</span></td>
                    <td className="n"><button className="small" onClick={() => go("/trade", { symbol: s.tic, amount: 10000, issuer: r.v.iss })}>{tx("去比价", "Compare")}</button></td>
                  </tr>
                  {expand && (r.v.pools ?? []).map((p) => (
                    <tr key={r.v.mint + p.dex} className="pool-row">
                      <td><span className="pool-name">{p.name}{p.pools > 1 ? tx(` · ${p.pools} 个池子`, ` · ${p.pools} pools`) : ""}</span></td>
                      <td className="n num">{cash(p.px, 2)}</td>
                      <td className="n"><Delta v={s.stock?.px ? (p.px / s.stock.px - 1) * 100 : null} invert signed /></td>
                      <td className="n"><Delta v={p.chg} /></td>
                      <td />
                      <td className="n num">{big(p.liq, en)}</td>
                      <td className="n num">{big(p.vol, en)}</td>
                      <td colSpan={2}><small className="source">{p.jup ? tx("可单独询价", "Quotable on its own") : tx("Jupiter 不单独报价", "Not quoted separately by Jupiter")}</small></td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** Pools of one stock's tokens, for the trade page's quote details. */
export function PoolTable({ stock }: { stock: Stock }) {
  const tx = useTx(), en = useContext(Lang);
  const list = stock.versions.flatMap((v) => (v.pools ?? []).map((p) => ({ v, p })));
  if (!list.length) return null;
  return (
    <div className="table-wrap">
      <table className="tok-table compact">
        <thead><tr><th>{tx("代币", "Token")}</th><th>{tx("场所", "Venue")}</th><th className="n">{tx("池子价", "Pool price")}</th><th className="n">{tx("流动性", "Liquidity")}</th><th className="n">{tx("24 小时成交", "24h volume")}</th></tr></thead>
        <tbody>
          {list.map(({ v, p }) => (
            <tr key={v.mint + p.dex}><td className="num">{v.sym}</td><td>{p.name}</td><td className="n num">{cash(p.px, 2)}</td><td className="n num">{big(p.liq, en)}</td><td className="n num">{big(p.vol, en)}</td></tr>
          ))}
        </tbody>
      </table>
      <small className="source">{tx("Solana 池子，来自 CoinGecko 链上数据，每小时更新。", "Solana pools from CoinGecko onchain data, hourly.")}</small>
    </div>
  );
}
