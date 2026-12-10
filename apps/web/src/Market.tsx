import React, { useContext, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { Lang, sp, useTx, cash, usd, big, pct, ago, stamp, useNow, go, setQuery, IssuerName, IssuerMark, StockMark, type Route } from "./core";
import { rankQuotes } from "../../../packages/quotes/src/index";
import { useMarket, findStock, bucketQuotes, hourlyBasis, type Stock, type MarketData } from "./marketData";

const SOLANA_ISSUERS = new Set(["xStocks", "Ondo", "Backpack", "Securitize"]);

export default function Market({ route }: { route: Route }) {
  const m = useMarket();
  const tic = route.q.get("stock");
  const stock = tic ? m.stocks.find((s) => s.tic === tic) : null;
  return stock ? <StockDetail stock={stock} /> : <Overview route={route} />;
}

function DataLine() {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow();
  return (
    <small className={"source" + (m.mode === "live" ? "" : " warn")}>
      {m.mode === "live"
        ? tx(`CoinGecko，${sp(ago(m.asOf, en, now))}更新`, `CoinGecko, updated ${ago(m.asOf, en, now)}`)
        : tx(`实时数据没接上，下面是 ${sp(stamp(m.asOf, en))}的旧数据`, `Live data isn't connected. Showing old data from ${stamp(m.asOf, en)}`)}
    </small>
  );
}

const KINDS = [
  { k: "cex", zh: "交易所", en: "Exchanges" },
  { k: "dex", zh: "链上", en: "Onchain" },
  { k: "issuer", zh: "发行方平台", en: "Issuer apps" },
] as const;
type Kind = (typeof KINDS)[number]["k"];
const AMOUNTS = [1000, 10000, 50000];
const short = (n: number) => `$${n / 1000}K`;
const pctText = (x: number) => (x > 0 && x < 0.1 ? "<0.1%" : x.toFixed(1) + "%");
function groupBy(rows: { key: string; vol: number }[]) {
  const g = new Map<string, number>();
  for (const r of rows) g.set(r.key, (g.get(r.key) ?? 0) + r.vol);
  return [...g.entries()].map(([name, vol]) => ({ name, vol })).sort((a, b) => b.vol - a.vol);
}
/** "Cost of a wrong pick" for one stock at one hourly amount, by the same rules as the trade page. */
export function pickCost(m: MarketData, tic: string, amount: number) {
  return rankQuotes(bucketQuotes(m, tic, amount));
}

function Overview({ route }: { route: Route }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow();
  const k = m.kpis;
  const q = route.q;
  const scope = m.stocks.some((s) => s.tic === q.get("scope")) ? q.get("scope")! : "all";
  const kind = (KINDS.some((x) => x.k === q.get("cat")) ? q.get("cat") : "dex") as Kind;
  const chain = kind === "dex" ? q.get("chain") : null;
  const view = q.get("view") === "cmp" ? "cmp" : "vol";
  const amount = AMOUNTS.includes(Number(q.get("amount"))) ? Number(q.get("amount")) : 10000;
  const set = (p: Record<string, string | number | undefined>) => (setQuery(p), dispatchEvent(new Event("ww:route")));

  const inScope = scope === "all" ? m.stocks : m.stocks.filter((s) => s.tic === scope);
  const venues = inScope.flatMap((s) => s.venues);
  const total = venues.reduce((a, v) => a + v.vol, 0);
  const byKind = KINDS.map((x) => ({ ...x, vol: venues.filter((v) => v.kind === x.k).reduce((a, v) => a + v.vol, 0) }));
  const kindVenues = venues.filter((v) => v.kind === kind);
  const levelRows = kind === "dex" && !chain
    ? groupBy(kindVenues.map((v) => ({ key: v.chain || tx("其他链", "Other chains"), vol: v.vol })))
    : groupBy(kindVenues.filter((v) => !chain || v.chain === chain).map((v) => ({ key: v.venue, vol: v.vol })));
  const levelTotal = levelRows.reduce((a, r) => a + r.vol, 0);
  const kindName = (x: Kind) => { const f = KINDS.find((y) => y.k === x)!; return en ? f.en : f.zh; };
  const level = chain ?? kindName(kind);
  const cut = levelRows.length > 9 ? 8 : levelRows.length;
  const shown = levelRows.slice(0, cut), rest = levelRows.slice(cut);
  const scopeStock = scope === "all" ? null : inScope[0];

  const vol = (s: Stock) => s.venues.reduce((a, v) => a + v.vol, 0);
  const volRows = [...m.stocks].sort((a, b) => vol(b) - vol(a));
  const cmpRows = m.stocks
    .map((s) => ({ s, r: pickCost(m, s.tic, amount) }))
    .sort((a, b) => (b.r.best && b.r.worst ? b.r.costUsd! : -1) - (a.r.best && a.r.worst ? a.r.costUsd! : -1));

  return (
    <main className="market">
      <h1>{tx("美股代币，都在哪儿成交", "Where stock tokens trade")}</h1>
      <p className="lede">{tx(`我们跟踪的 ${m.stocks.length} 只热门美股，它们的代币过去 24 小时在哪儿成交、成交了多少。看中哪只，直接去比价。`, `The tokens of the ${m.stocks.length} popular US stocks we track: where they traded in the last 24 hours, and how much. See one you like? Go compare.`)}</p>

      <section className="whole-market" aria-label={tx("整个市场", "The whole market")}>
        <span className="label">{tx("放眼整个市场", "The whole market")}</span>
        <p><b className="num">{k.tokenCount.toLocaleString("en-US")}</b>{tx("只美股和 ETF 已上链", "stocks and ETFs onchain")}</p>
        <p><b className="num">{big(k.tokenCap, en)}</b>{tx("代币总市值", "token market cap")}</p>
        <p><b className="num">{big(k.tokenVol, en)}</b>{tx(`最活跃的 ${k.tokenVolCount.toLocaleString("en-US")} 个代币，一天成交`, `one day's volume, top ${k.tokenVolCount.toLocaleString("en-US")} tokens`)}</p>
        <span className="end">
          <DataLine />
          <details className="method">
            <summary>{tx("怎么算的", "How it's counted")}</summary>
            <p>
              {tx(
                `全部数据来自 CoinGecko。“整个市场”是 CoinGecko 收录的全部股票和 ETF 代币；下面的成交只算我们跟踪的 ${m.stocks.length} 只，是过去 24 小时的现货成交，不含合约。同一只股票在某个市场的价格，如果偏离它在所有市场的中间价 5% 以上，这个市场不计入，避免异常报价把数字带偏。成交多只说明交易集中，不代表价格更好，也不代表资金流入。`,
                `All data comes from CoinGecko. "The whole market" is every stock and ETF token CoinGecko tracks; the volumes below cover only our ${m.stocks.length} stocks: 24-hour spot volume, perpetuals excluded. A market whose price is more than 5% from the stock's median across markets is left out so outliers don't skew the numbers. High volume means trading is concentrated there, not that prices are better or money is flowing in.`,
              )}
            </p>
          </details>
        </span>
      </section>

      <section className="card dist">
        <div className="dist-head">
          <div>
            <h2>{scopeStock ? tx(`${scopeStock.tic} ${scopeStock.cn}，过去 24 小时`, `${scopeStock.tic} ${scopeStock.en}, last 24 hours`) : tx(`${m.stocks.length} 只股票，过去 24 小时`, `${m.stocks.length} stocks, last 24 hours`)}</h2>
            <p className="total"><b className="num">{big(total, en)}</b>{tx("一共成交", "traded in total")}</p>
          </div>
          <div className="scope">
            <label htmlFor="scope">{tx("只看", "Show")}</label>
            <select id="scope" value={scope} onChange={(e) => set({ scope: e.target.value === "all" ? undefined : e.target.value })}>
              <option value="all">{tx(`全部 ${m.stocks.length} 只`, `All ${m.stocks.length}`)}</option>
              {m.stocks.map((s) => <option key={s.tic} value={s.tic}>{s.tic} {en ? s.en : s.cn}</option>)}
            </select>
            {scope !== "all" && <button className="text-link" onClick={() => set({ scope: undefined })}>{tx(`看全部 ${m.stocks.length} 只`, `Show all ${m.stocks.length}`)}</button>}
          </div>
        </div>
        <div className="stack" role="img" aria-label={byKind.map((x) => `${en ? x.en : x.zh} ${total ? pctText((x.vol / total) * 100) : "0%"}`).join(", ")}>
          {byKind.map((x) => <i key={x.k} className={"k-" + x.k + (x.k === kind ? " on" : "")} style={{ flexGrow: Math.max(total ? (x.vol / total) * 100 : 0, 0.6) }} />)}
        </div>
        <div className="kinds" role="radiogroup" aria-label={tx("成交类别", "Where it traded")}>
          {byKind.map((x) => (
            <button key={x.k} role="radio" aria-checked={x.k === kind} onClick={() => set({ cat: x.k === "dex" ? undefined : x.k, chain: undefined })}>
              <span><i className={"k-" + x.k} />{en ? x.en : x.zh}</span>
              <b className="num">{big(x.vol, en)} <small>{total ? pctText((x.vol / total) * 100) : "—"}</small></b>
            </button>
          ))}
        </div>
        <div className="crumbs">
          <nav aria-label={tx("下钻路径", "Drill-down path")}>
            {chain ? (
              <>
                <button className="text-link" onClick={() => set({ chain: undefined })}>{kindName(kind)}</button>
                <span aria-hidden="true">/</span>
                <b>{chain}</b>
              </>
            ) : (
              <b>{kindName(kind)}</b>
            )}
          </nav>
          <small className="source">{tx(`${level}一共 ${big(levelTotal, en)}`, `${level} total ${big(levelTotal, en)}`)}</small>
        </div>
        {levelRows.length ? (
          <div className="table-wrap">
            <table className="drill">
              <thead>
                <tr>
                  <th>{kind === "dex" && !chain ? tx("公链", "Chain") : tx("交易场所", "Venue")}</th>
                  <th className="n">{tx("成交额", "Volume")}</th>
                  <th>{tx(`在${level}里占`, `Share of ${level}`)}</th>
                  <th className="n">{tx("占全部", "Share of all")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const sh = levelTotal ? (r.vol / levelTotal) * 100 : 0;
                  return (
                    <tr key={r.name}>
                      <th scope="row">{r.name}</th>
                      <td className="n num">{big(r.vol, en)}</td>
                      <td><span className="bar"><i className={"k-" + kind} style={{ width: `${sh}%` }} /></span><span className="num">{pctText(sh)}</span></td>
                      <td className="n num">{total ? pctText((r.vol / total) * 100) : "—"}</td>
                      <td className="n">{kind === "dex" && !chain && <button className="ghost small" onClick={() => set({ chain: r.name })}>{tx("展开", "Expand")}</button>}</td>
                    </tr>
                  );
                })}
                {rest.length > 0 && (
                  <tr className="rest">
                    <th scope="row">{tx(`其他 ${rest.length} 个`, `${rest.length} others`)}</th>
                    <td className="n num">{big(rest.reduce((a, r) => a + r.vol, 0), en)}</td>
                    <td><span className="num">{pctText((rest.reduce((a, r) => a + r.vol, 0) / (levelTotal || 1)) * 100)}</span></td>
                    <td className="n num">{pctText((rest.reduce((a, r) => a + r.vol, 0) / (total || 1)) * 100)}</td>
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-line">{tx("这个范围里没有成交记录。", "No trades recorded here.")}</p>
        )}
        <p className="source">{tx("成交多，只说明这里人多，不代表价格更好。", "High volume means lots of trading, not better prices.")}</p>
      </section>

      <section className="card stocks">
        <div className="stocks-head">
          <h2>{tx(`${m.stocks.length} 只股票`, `${m.stocks.length} stocks`)}</h2>
          <div className="seg" role="tablist" aria-label={tx("列表视图", "List view")}>
            <button role="tab" aria-selected={view === "vol"} onClick={() => set({ view: undefined })}>{tx("看成交", "Volume")}</button>
            <button role="tab" aria-selected={view === "cmp"} onClick={() => set({ view: "cmp" })}>{tx("看比价", "Compare")}</button>
          </div>
          {view === "cmp" && (
            <div className="amounts">
              <span>{tx("同样花", "For the same")}</span>
              <div className="seg quiet" role="radiogroup" aria-label={tx("金额", "Amount")}>
                {AMOUNTS.map((n) => <button key={n} role="radio" aria-checked={n === amount} className="num" onClick={() => set({ amount: n === 10000 ? undefined : n })}>{short(n)}</button>)}
              </div>
              <small className={"source" + (m.mode === "live" ? "" : " warn")}>{hourlyBasis(m, en, now)}</small>
            </div>
          )}
        </div>
        {view === "vol" ? (
          <div className="table-wrap">
            <table className="stock-list">
              <thead>
                <tr>
                  <th>{tx("股票", "Stock")}</th>
                  <th className="n">{tx("24 小时成交", "24h volume")}</th>
                  <th>{tx("成交分布", "Split")}</th>
                  <th>{tx("成交最多在", "Most traded on")}</th>
                  <th>{tx("谁发了代币", "Issuers")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {volRows.map((s) => {
                  const v = vol(s);
                  const parts = KINDS.map((x) => s.venues.filter((y) => y.kind === x.k).reduce((a, y) => a + y.vol, 0));
                  const top = groupBy(s.venues.map((y) => ({ key: y.chain && y.kind === "dex" ? `${y.venue}（${y.chain}）` : y.venue, vol: y.vol })))[0];
                  return (
                    <tr key={s.tic} className={s.tic === scope ? "hl" : ""}>
                      <th scope="row"><span className="stock-cell"><StockMark tic={s.tic} /><span><b className="num">{s.tic}</b><small>{en ? s.en : s.cn}</small></span></span></th>
                      <td className="n num">{v ? big(v, en) : "—"}</td>
                      <td>
                        <span className="mini-stack">{KINDS.map((x, i) => <i key={x.k} className={"k-" + x.k} style={{ flexGrow: v ? (parts[i] / v) * 100 : 0 }} />)}</span>
                        <small className="num">{v ? parts.map((p) => Math.round((p / v) * 100) + "%").join(" / ") : "—"}</small>
                      </td>
                      <td>{top ? <>{top.name} <small className="num">{Math.round((top.vol / (v || 1)) * 100)}%</small></> : "—"}</td>
                      <td><span className="marks">{s.versions.map((x) => <span key={x.iss} title={x.iss}><IssuerMark issuer={x.iss} size={24} /></span>)}</span></td>
                      <td className="n">
                        <span className="row-actions">
                          <a className="text-link" href={"#/market?stock=" + s.tic} onClick={(e) => (e.preventDefault(), go("/market", { stock: s.tic }))}>{tx("明细", "Details")}</a>
                          <button className="ghost small" onClick={() => go("/trade", { symbol: s.tic, amount: 10000 })}>{tx("去比价", "Compare")}</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="stock-list">
                <thead>
                  <tr>
                    <th>{tx("股票", "Stock")}</th>
                    <th>{tx("问了几家", "Issuers asked")}</th>
                    <th className="n">{tx("选错少拿", "Cost of a wrong pick")}</th>
                    <th>{tx("该去哪家", "Where to go")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cmpRows.map(({ s, r }) => {
                    const quoted = r.rows.length, ok = r.rows.filter((x) => x.eligible).length;
                    const none = !r.best || !r.worst;
                    return (
                      <tr key={s.tic} className={s.tic === scope ? "hl" : ""}>
                        <th scope="row"><span className="stock-cell"><StockMark tic={s.tic} /><span><b className="num">{s.tic}</b><small>{en ? s.en : s.cn}</small></span></span></th>
                        <td>{tx(`问了 ${quoted} 家，${ok} 家能比`, `Asked ${quoted}, ${ok} comparable`)}</td>
                        <td className={"n num" + (none ? " muted" : r.close ? " quiet" : "")}>{none ? tx("没得比", "Nothing to compare") : usd(r.costUsd ?? 0)}</td>
                        <td>{none ? (r.best ? tx(`只有 ${r.best.issuer} 能比`, `Only ${r.best.issuer} is comparable`) : "—") : r.close ? tx("差不多，选哪家都行", "Close; any is fine") : tx(`去 ${r.best!.issuer}，别选 ${r.worst!.issuer}`, `Go ${r.best!.issuer}, avoid ${r.worst!.issuer}`)}</td>
                        <td className="n"><button className="ghost small" onClick={() => go("/trade", { symbol: s.tic, amount })}>{tx("去比价", "Compare")}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="source">{tx("“选错少拿”：同样花这笔钱，选到最差的那家，比最划算的那家少拿多少，按参考价折成美元。只有一家能比的排在最后。点“去比价”会重新问一遍实时报价。", "“Cost of a wrong pick”: for the same money, how much less the worst issuer gives than the best, valued at the reference price. Stocks with only one comparable issuer go last. Compare asks for fresh live quotes.")}</p>
          </>
        )}
      </section>

      {m.issuers.length > 0 && (
        <details className="card more">
          <summary>{tx("另看：谁家的代币被交易得最多", "Also: whose tokens trade the most")}</summary>
          <Leader
            title=""
            note={tx(`范围和上面不同：成交最多的 ${k.tokenVolCount.toLocaleString("en-US")} 个股票代币，按发行方合计，24 小时成交`, `A different scope from above: the top ${k.tokenVolCount.toLocaleString("en-US")} stock tokens by volume, grouped by issuer, 24h`)}
            rows={m.issuers.filter((i) => i.name !== "Other").slice(0, 8).map((i) => ({ name: i.name, vol: i.vol, extra: `${i.share.toFixed(0)}%`, hl: SOLANA_ISSUERS.has(i.name) }))}
          />
          <small className="source">{tx("紫色是在 Solana 上发行的。", "Purple marks issuers on Solana.")}</small>
        </details>
      )}
    </main>
  );
}

function Leader({ title, note, rows }: { title: string; note: string; rows: { name: string; vol: number; extra?: string; hl?: boolean }[] }) {
  const en = useContext(Lang);
  const max = rows[0]?.vol || 1;
  return (
    <section className="card leader">
      {title && <h3>{title}</h3>}
      <small>{note}</small>
      {rows.map((r, i) => (
        <div className="leader-row" key={r.name}>
          <small>{i + 1}</small>
          <b style={{ color: r.hl ? "var(--backpack)" : undefined }}>{r.name}</b>
          <div className="track">
            <span style={{ width: `${(r.vol / max) * 100}%`, background: r.hl ? "var(--backpack)" : "var(--text)" }} />
          </div>
          <span className="num">{big(r.vol, en)}</span>
          {r.extra ? <small className="extra">{r.extra}</small> : <small className="extra" />}
        </div>
      ))}
    </section>
  );
}

function StockDetail({ stock }: { stock: Stock }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  return (
    <main className="market">
      <button className="text-link back" onClick={() => go("/market")}>
        <ArrowLeft size={16} /> {tx("回到看板", "Back to the dashboard")}
      </button>
      <h1>
        {stock.tic} <span className="muted">{en ? stock.en : stock.cn}</span>
      </h1>
      <DataLine />
      <div className="four-grid kpis">
        {[
          [stock.ref ? cash(stock.ref, 2) : "—", tx("参考价", "Reference price"), stock.refSource === "perps" ? tx(`${stock.refVenues.join("、")} 永续合约，按成交量加权`, `${stock.refVenues.join(", ")} perpetuals, volume-weighted`) : tx("CoinGecko 综合价", "CoinGecko composite")],
          [big(stock.spot, en), tx("24 小时现货成交", "24h spot volume"), tx(`${stock.venues.length} 个交易市场`, `${stock.venues.length} markets`)],
          [stock.perp ? big(stock.perp, en) : "—", tx("24 小时合约成交", "24h perp volume"), stock.spot && stock.perp ? tx(`是现货的 ${(stock.perp / stock.spot).toFixed(1)} 倍`, `${(stock.perp / stock.spot).toFixed(1)}× spot`) : ""],
          ...(() => { const r = pickCost(m, stock.tic, 10000); return [[r.best && r.worst ? usd(r.costUsd ?? 0) : "—", tx("买 $1 万，选错少拿", "Cost of a wrong pick at $10K"), r.best && r.worst ? (r.close ? tx("差不多，选哪家都行", "Close; any is fine") : tx(`去 ${r.best.issuer}，别选 ${r.worst.issuer}`, `Go ${r.best.issuer}, avoid ${r.worst.issuer}`)) : tx("不到两家能比", "Fewer than two to compare")]]; })(),
        ].map(([v, l, s]) => (
          <div className="card" key={l}>
            <small>{l}</small>
            <strong className="num">{v}</strong>
            <small className="source">{s}</small>
          </div>
        ))}
      </div>
      <div className="market-select">
        <span />
        <button className="primary" onClick={() => go("/trade", { symbol: stock.tic, amount: 10000 })}>
          {tx(`去比价：在 Solana 上买 ${stock.tic}`, `Compare: buy ${stock.tic} on Solana`)} <ArrowUpRight size={16} />
        </button>
      </div>
      <VenueTable stock={stock} />
    </main>
  );
}

export function VenueTable({ stock, compact = false }: { stock: Stock; compact?: boolean }) {
  const tx = useTx(), en = useContext(Lang);
  const [all, setAll] = useState(false);
  const list = compact ? stock.venues.filter((v) => v.chain !== "Solana") : stock.venues;
  const rows = list.slice(0, all ? 999 : compact ? 8 : 20);
  const ref = stock.ref;
  return (
    <section className="card table-wrap venue-table">
      <h3>{compact ? tx(`Solana 以外，${stock.tic} 在别处卖多少`, `Outside Solana: what ${stock.tic} sells for elsewhere`) : tx(`同一只 ${stock.tic}，全网各卖多少`, `The same ${stock.tic}, priced everywhere`)}</h3>
      <p className="source">
        {tx(
          `每行是一个交易市场：交易场所、代币版本和计价币都相同。只有一个池子的行显示 24 小时内最新成交价；多个池子合并的行，价格按各池子成交量加权。${ref ? "右边和参考价比。" : ""}仅供参考，不是你下单时能拿到的价格。`,
          `Each row is one market: the same venue, token version and quote currency. A row with one pool shows the latest trade in the last 24h; a row merging several pools shows their volume-weighted price.${ref ? " Compared with the reference price." : ""} For reference only; not the price you would get.`,
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>{tx("交易场所", "Venue")}</th>
            <th>{tx("代币", "Token")}</th>
            <th className="n">{tx("成交价", "Trade price")}</th>
            <th className="n">{tx("和参考价比", "Vs. reference")}</th>
            <th className="n">{tx("24 小时成交", "24h volume")}</th>
            <th className="n">{tx("买卖价差", "Spread")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((v, i) => {
            const dev = ref ? (v.px / ref - 1) * 100 : null;
            return (
              <tr key={i}>
                <td>
                  <span className={"chain-tag" + (v.chain === "Solana" ? " sol" : "")}>{v.kind === "cex" ? tx("交易所", "Exchange") : v.kind === "issuer" ? tx("发行方平台", "Issuer app") : v.chain}</span> {v.venue}
                  {v.pools > 1 && <small className="pools">{tx(`${v.pools} 个池子`, `${v.pools} pools`)}</small>}
                </td>
                <td>
                  {v.token}
                  {v.quote ? <small className="pools">{tx(`以 ${v.quote} 计价`, `in ${v.quote}`)}</small> : null}
                </td>
                <td className="n num">{cash(v.px, 2)}</td>
                <td className="n num" style={{ color: dev == null ? undefined : dev < 0 ? "var(--cheaper)" : "var(--pricier)" }}>
                  {dev == null ? "—" : pct(dev)}
                </td>
                <td className="n num">{big(v.vol, en)}</td>
                <td className="n num">{v.spread != null ? v.spread.toFixed(2) + "%" : "—"}</td>
                <td className="n">
                  {v.chain === "Solana" ? (
                    <a href={"#/trade?symbol=" + stock.tic} onClick={(e) => (e.preventDefault(), go("/trade", { symbol: stock.tic, amount: 10000 }))} className="text-link">
                      {tx("在本站比价", "Compare here")}
                    </a>
                  ) : v.url ? (
                    <a href={v.url} target="_blank" rel="noreferrer" className="text-link">
                      {tx(`去 ${v.venue}`, `Open ${v.venue}`)} <ExternalLink size={12} />
                    </a>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {list.length > rows.length && (
        <button className="text-link" onClick={() => setAll(true)}>
          {tx(`看全部 ${list.length} 个`, `Show all ${list.length}`)} <ChevronDown size={14} />
        </button>
      )}
      {all && compact && (
        <button className="text-link" onClick={() => setAll(false)}>
          {tx("收起", "Show less")} <ChevronUp size={14} />
        </button>
      )}
    </section>
  );
}
