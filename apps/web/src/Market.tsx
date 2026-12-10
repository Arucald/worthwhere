import React, { useContext, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { Lang, sp, useTx, cash, usd, big, pct, ago, stamp, useNow, go, setQuery, IssuerName, type Route } from "./core";
import { useMarket, findStock, type Stock, type MarketData } from "./marketData";

const SOLANA_ISSUERS = new Set(["xStocks", "Ondo", "Backpack", "Securitize"]);
type SortKey = "spot" | "gap" | "perp" | "venues";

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
        ? tx(`数据来自 CoinGecko，${sp(ago(m.asOf, en, now))}更新，每小时刷新`, `Data from CoinGecko, updated ${ago(m.asOf, en, now)}, refreshed hourly`)
        : tx(`实时数据暂时没有接上，下面是 ${stamp(m.asOf, en)} 的数据快照`, `Live data is not connected yet. Showing the snapshot from ${stamp(m.asOf, en)}`)}
    </small>
  );
}

function Overview({ route }: { route: Route }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const sort = (["spot", "gap", "perp", "venues"].includes(route.q.get("sort") || "") ? route.q.get("sort") : "spot") as SortKey;
  const k = m.kpis;
  // Spot volume split three ways over the same denominator: exchanges, onchain DEXs and issuer apps.
  const mix = useMemo(() => {
    const t = { cex: 0, dex: 0, issuer: 0 };
    for (const s of m.stocks) for (const v of s.venues) t[v.kind] += v.vol;
    const all = t.cex + t.dex + t.issuer;
    return all ? { cex: (t.cex / all) * 100, dex: (t.dex / all) * 100, issuer: (t.issuer / all) * 100 } : null;
  }, [m]);
  const share = (x: number) => (x > 0 && x < 1 ? "<1" : Math.round(x).toString()) + "%";
  const rows = useMemo(() => {
    const val = (s: Stock) => (sort === "gap" ? (s.gap10k?.usd ?? -1) : sort === "perp" ? (s.spot ? s.perp / s.spot : -1) : sort === "venues" ? s.venues.length : s.spot);
    return [...m.stocks].sort((a, b) => val(b) - val(a));
  }, [m, sort]);
  const head = (key: SortKey, z: string, e: string) => (
    <th className="n">
      <button className={"sort" + (sort === key ? " on" : "")} aria-pressed={sort === key} onClick={() => (setQuery({ sort: key === "spot" ? undefined : key }), dispatchEvent(new Event("ww:route")))}>
        {tx(z, e)}
        {sort === key ? <ChevronDown size={14} /> : null}
      </button>
    </th>
  );
  return (
    <main className="market">
      <h1>{tx("代币化美股全景", "Tokenized US stocks, everywhere")}</h1>
      <p>{tx("先看整体规模，再挑一只股票，看它在每个交易所和每条链上卖多少。", "Start with the whole market, then pick a stock to see what it sells for on every exchange and chain.")}</p>
      <DataLine />

      <div className="four-grid kpis">
        {[
          [big(k.tokenCap, en), tx("股票和 ETF 代币总市值", "Stock and ETF token market cap"), tx(`CoinGecko 收录的 ${k.tokenCount} 只股票和 ETF，含各自的全部代币版本`, `${k.tokenCount} stocks and ETFs tracked by CoinGecko, all token versions included`)],
          ...(k.tokenVol
            ? [[big(k.tokenVol, en), tx("代币化股票 24 小时成交", "Tokenized stock 24h volume"), tx(`成交最多的 ${k.tokenVolCount} 个代币，交易所和链上合计`, `Top ${k.tokenVolCount} tokens, exchanges and onchain`)]]
            : []),
          [big(k.coveredVol, en), tx(`本站 ${m.stocks.length} 只股票 24 小时现货成交`, `24h spot volume, our ${m.stocks.length} stocks`), tx("所有交易所和链上合计", "All exchanges and chains")],
          [mix ? share(mix.cex) : "—", tx("其中在交易所成交", "Of which on exchanges"), mix ? tx(`链上 ${share(mix.dex)}，发行方平台 ${share(mix.issuer)}`, `Onchain ${share(mix.dex)}, issuer apps ${share(mix.issuer)}`) : ""],
        ].map(([v, l, s]) => (
          <div className="card" key={l}>
            <small>{l}</small>
            <strong className="num">{v}</strong>
            <small className="source">{s}</small>
          </div>
        ))}
      </div>

      <section className="card table-wrap stock-table">
        <div className="section-heading">
          <h3>{tx("逐只对比", "Stock by stock")}</h3>
          <small className="source">{tx("点一行看这只股票在各处的价格", "Click a row to see its prices everywhere")}</small>
        </div>
        <table>
          <thead>
            <tr>
              <th>{tx("股票", "Stock")}</th>
              {head("spot", "24 小时现货成交", "24h spot volume")}
              {head("venues", "交易市场", "Markets")}
              <th className="n">{tx("Solana 发行方", "Solana issuers")}</th>
              {head("gap", "$1 万到手差值", "Gap per $10K")}
              {head("perp", "合约成交是现货的", "Perps vs. spot")}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.tic} className="clickable" onClick={() => go("/market", { stock: s.tic })}>
                <td>
                  <b>{s.tic}</b>
                  <small>{en ? s.en : s.cn}</small>
                </td>
                <td className="n num">{big(s.spot, en)}</td>
                <td className="n num">{s.venues.length}</td>
                <td className="n num">{s.versions.filter((v) => v.iss !== "Securitize").length}</td>
                <td className="n num">{s.gap10k ? usd(s.gap10k.usd) : "—"}</td>
                <td className="n num">{s.spot && s.perp ? `${(s.perp / s.spot).toFixed(1)}×` : "—"}</td>
                <td className="n">
                  <a
                    href={"#/market?stock=" + s.tic}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      go("/market", { stock: s.tic });
                    }}
                    className="text-link"
                  >
                    {tx("看明细", "Details")} <ArrowUpRight size={14} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="source">
          {tx(
            "“交易市场”：同一交易场所里，每个代币版本、每种计价币各算一个，所以不等于交易所家数。“$1 万到手差值”：同样花 $1 万，在符合本站规则的 Solana 发行方里，到手最多和最少相差的代币数，按参考价折成美元，用整点报价计算。“合约成交是现货的”：各交易所永续合约 24 小时成交额，除以这只股票全部代币的现货成交额。",
            "“Markets”: each token version and quote currency on a venue counts once, so this is not the number of exchanges. “Gap per $10K”: for the same $10K, the difference in tokens received between the Solana issuers giving the most and the fewest, among those meeting this site's rules, valued at the reference price, from hourly quotes. “Perps vs. spot”: 24h perpetual volume divided by spot volume across all of the stock's tokens.",
          )}
        </p>
      </section>

      <div className="two-grid">
        <Leader title={tx("交易所现货榜", "Exchange spot leaderboard")} note={tx(`${m.stocks.length} 只股票，24 小时成交`, `${m.stocks.length} stocks, 24h volume`)} rows={m.cex.map((c) => ({ name: c.name, vol: c.vol, extra: c.spread != null ? tx(`价差 ${c.spread.toFixed(2)}%`, `spread ${c.spread.toFixed(2)}%`) : "" }))} />
        <Leader title={tx("公链现货榜", "Chain spot leaderboard")} note={tx(`${m.stocks.length} 只股票，链上 DEX，24 小时成交`, `${m.stocks.length} stocks, onchain DEXs, 24h volume`)} rows={m.chains.slice(0, 8).map((c) => ({ name: c.name, vol: c.vol, extra: c.dex.join(", "), hl: c.name === "Solana" }))} />
      </div>
      {m.issuers.length > 0 && (
        <Leader
          title={tx("发行方榜：谁家的代币在被交易", "Issuer leaderboard: whose tokens are trading")}
          note={tx(`成交最多的 ${k.tokenVolCount} 个代币，24 小时成交，紫色为 Solana 上发行`, `Top ${k.tokenVolCount} tokens, 24h volume; purple marks issuers on Solana`)}
          rows={m.issuers.filter((i) => i.name !== "Other").slice(0, 8).map((i) => ({ name: i.name, vol: i.vol, extra: `${i.share.toFixed(0)}%`, hl: SOLANA_ISSUERS.has(i.name) }))}
        />
      )}
      <button className="text-link" onClick={() => go("/agent")}>
        {tx("这些数据也能通过接口按次调用", "This data is also available through the pay-per-call API")} <ArrowUpRight size={16} />
      </button>
    </main>
  );
}

function Leader({ title, note, rows }: { title: string; note: string; rows: { name: string; vol: number; extra?: string; hl?: boolean }[] }) {
  const en = useContext(Lang);
  const max = rows[0]?.vol || 1;
  return (
    <section className="card leader">
      <h3>{title}</h3>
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
        <ArrowLeft size={16} /> {tx("回到全景", "Back to overview")}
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
          [stock.gap10k ? usd(stock.gap10k.usd) : "—", tx("$1 万到手差值", "Gap per $10K"), stock.gap10k ? tx(`${stock.gap10k.best} 最多，${stock.gap10k.worst} 最少，按参考价折算`, `${stock.gap10k.best} most, ${stock.gap10k.worst} fewest, at reference`) : tx("符合规则的发行方不足两家", "Fewer than two issuers meet the rules")],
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
          {tx(`比一比在 Solana 上买 ${stock.tic}`, `Compare buying ${stock.tic} on Solana`)} <ArrowUpRight size={16} />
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
