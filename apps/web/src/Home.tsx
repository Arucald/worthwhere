import React, { lazy, Suspense, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, ShieldCheck, Wallet } from "lucide-react";
import { rankQuotes, RESTRICTED } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, big, tokens, useNow, go, IssuerMark, StockMark, TokenIcon } from "./core";
import { useMarket, findStock, bucketQuotes, quoteTime, type MarketData } from "./marketData";
import { useQuotes, MIN_AMOUNT, MAX_AMOUNT } from "./live";
import { verdict, rowTag, reasonText, SourceLine } from "./verdicts";
import { useLookalikes } from "./lookalikes";
import { venueName } from "./stockPrice";

const Prism = lazy(() => import("./Prism"));
/** Stocks in the hero example. Each one is shown only when the hourly data has it. */
const HERO_STOCKS = ["AAPL", "GOOGL", "HOOD", "NVDA"];
const AMOUNTS = [1000, 10000, 50000];
/** The stock used for the sections below the hero and the agent sample. */
const CASE = "AAPL";
const short = (n: number) => `$${n / 1000}K`;
function parseAmount(t: string) {
  const n = Number(t.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= MIN_AMOUNT && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : null;
}
/** Ranked hourly quotes for one stock at one of the three amounts. Real Jupiter quotes from the refresh, not live. */
function hourly(m: MarketData, tic: string, amount: number) {
  return rankQuotes(bucketQuotes(m, tic, amount));
}
function useTimeLabel() {
  const m = useMarket(), en = useContext(Lang), now = useNow(60000), tx = useTx();
  return m.mode === "live"
    ? tx(`${quoteTime(m, en, now)} 的真实报价`, `Real quotes from ${quoteTime(m, en, now)}`)
    : tx(`${quoteTime(m, en, now)} 的旧数据，不是现在的价格`, `Old data from ${quoteTime(m, en, now)}, not current prices`);
}

export default function Home() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const stocks = HERO_STOCKS.filter((t) => m.stocks.some((s) => s.tic === t));
  const [symbol, setSymbol] = useState(stocks[0] ?? m.stocks[0].tic);
  const [text, setText] = useState("10000");
  const [custom, setCustom] = useState("");
  const typed = parseAmount(text);
  const [amount, setAmount] = useState<number | null>(10000);
  useEffect(() => {
    const id = setTimeout(() => setAmount(typed), 450);
    return () => clearTimeout(id);
  }, [text]);
  const s = findStock(m, symbol);
  const run = useQuotes(m, symbol, amount, 0);
  const loading = !run || run.status === "loading";
  const res = run && !loading ? run.ranked : null;
  const v = res ? verdict(res, tx) : null;
  const name = en ? s.en : s.cn;
  const open = s.versions.filter((x) => !RESTRICTED.has(x.iss));
  const rows = res ? [...res.rows].sort((a, b) => Number(a.reason === "whitelist") - Number(b.reason === "whitelist")) : [];
  return (
    <main className="home">
      <section className="home-hero">
        <div className="home-hero-copy">
          <h1>
            {tx("链上美股，", "Onchain stocks.")}
            <br />
            {tx("比比看再交易。", "Compare, then trade.")}
          </h1>
          <p className="intro">
            {tx(
              "同一只美股，Solana 上有好几家发的代币，还混着同名的冒牌货。买得少，差几毛钱；买得多，可能差上千美元。下单前，我们替你把每一家正版都问一遍。",
              "The same US stock comes as tokens from several issuers on Solana, alongside lookalikes. On a small order the gap is pennies; on a big one it can be over a thousand dollars. Before you trade, we ask every real one for you.",
            )}
          </p>
          <div className="example card">
            <div className="example-controls">
              <div className="seg" role="radiogroup" aria-label={tx("股票", "Stock")}>
                {stocks.map((t) => (
                  <button key={t} role="radio" aria-checked={t === symbol} onClick={() => setSymbol(t)}>
                    <StockMark tic={t} size={20} />
                    <span className="num">{t}</span>
                  </button>
                ))}
              </div>
              <div className="seg quiet" role="radiogroup" aria-label={tx("金额", "Amount")}>
                {AMOUNTS.map((n) => (
                  <button key={n} role="radio" aria-checked={!custom && typed === n} className="num" onClick={() => (setCustom(""), setText(String(n)))}>
                    {short(n)}
                  </button>
                ))}
                <label className={"seg-input num" + (custom ? " on" : "") + (custom && typed === null ? " invalid" : "")}>
                  <span className="sr-only">{tx("其他金额（USDC）", "Other amount (USDC)")}</span>
                  <span aria-hidden="true">$</span>
                  <input inputMode="decimal" autoComplete="off" placeholder={tx("其他", "Other")} value={custom}
                    onChange={(e) => { setCustom(e.target.value); setText(e.target.value || "10000"); }} aria-invalid={!!custom && typed === null} />
                </label>
              </div>
            </div>
            <p className="example-head">
              {typed === null
                ? tx(`金额填 ${cash(MIN_AMOUNT)} 到 ${cash(MAX_AMOUNT)}`, `Enter ${cash(MIN_AMOUNT)} to ${cash(MAX_AMOUNT)}`)
                : tx(`买 ${cash(typed)} ${name}，每家给你`, `Buy ${cash(typed)} of ${name} and each issuer gives you`)}
            </p>
            <ul className="example-rows" aria-live="polite" aria-busy={loading}>
              {loading
                ? open.map((x) => (
                    <li key={x.iss} className="skeleton" aria-hidden="true">
                      <i className="sk-mark" />
                      <span className="who"><i className="sk-line" /><i className="sk-line short" /></span>
                      <i className="sk-num" />
                      <span />
                    </li>
                  ))
                : rows.map((r) => {
                    const wl = r.reason === "whitelist";
                    const warn = !wl && !res!.close && (!r.eligible || r === res!.worst) && r !== res!.best;
                    const note = wl ? "" : r.eligible ? "" : reasonText(r, tx);
                    return (
                      <li key={r.issuer} className={(r === res!.best ? "best " : "") + (wl ? "off" : "")}>
                        <IssuerMark issuer={r.issuer} size={30} />
                        <span className="who">
                          {r.issuer}
                          {note && <small>{note}</small>}
                        </span>
                        <b className="num">{tokens(r.shares)} {tx("枚", "tokens")}</b>
                        <span className={"tag" + (warn ? " warn" : "")}>{wl ? tx("要开户才能买", "Needs an account") : rowTag(r, res!, tx)}</span>
                      </li>
                    );
                  })}
            </ul>
            {v && rows.length > 0 && (
              <div className="example-verdict">
                <p>{v.head}</p>
                {v.sub && <small>{v.sub}</small>}
              </div>
            )}
            <SourceLine run={run} />
          </div>
          <div className="actions">
            <button className="primary" disabled={typed === null} onClick={() => go("/trade", { symbol, amount: typed ?? undefined })}>{tx("去比价", "Compare now")}</button>
            <button onClick={() => go("/agent")}>{tx("接入 AI Agent", "For AI agents")}</button>
          </div>
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism rows={rows.filter((r) => r.reason !== "whitelist")} completed={!!res} english={en} cycle={(amount ?? 0) + symbol.charCodeAt(0)} />
          </Suspense>
        </div>
      </section>

      <Onchain />
      <Versions />
      <FourThings />
      <Board />

      <section className="home-trust">
        <p><Wallet size={20} aria-hidden="true" />{tx("不连你的钱包，不碰你的钱", "We never touch your wallet or money")}</p>
        <p><ArrowLeftRight size={20} aria-hidden="true" />{tx("报价都来自 Jupiter，现问现报", "Every quote comes from Jupiter, asked live")}</p>
        <p><ShieldCheck size={20} aria-hidden="true" />{tx("为了参赛只做模拟交易，下单不花真钱", "Simulated for the contest: no real money")}</p>
      </section>

      <section className="card agent-banner split">
        <div>
          <h2>{tx("下一位买家，可能是 AI", "The next buyer may be an AI")}</h2>
          <p>{tx("这套比价也能给 AI Agent 用：问一句买什么、买多少，拿回该去哪家买。", "AI agents can use the same comparison: ask what and how much, get back where to buy.")}</p>
          <button className="primary" onClick={() => go("/agent")}>{tx("看接口设计", "See the API design")}</button>
        </div>
        <AgentSample />
      </section>
    </main>
  );
}

function AgentSample() {
  const m = useMarket();
  const r = hourly(m, CASE, 50000);
  if (!r.best || m.settled === false) return null;
  return (
    <pre className="code num">
      {`GET /v1/quote?symbol=${CASE}&amount=50000\n`}
      <span className="ok">{`← best: ${r.best.issuer.toLowerCase()}, ${tokens(r.best.shares)} tokens\n`}</span>
      {r.worst && !r.close && <span className="bad">{`← avoid: ${r.worst.issuer.toLowerCase()}, −${usd(r.costUsd ?? 0)}`}</span>}
    </pre>
  );
}

function Onchain() {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), k = m.kpis;
  const d = new Date(m.asOf);
  const ok = m.settled !== false;
  return (
    <section className="home-band">
      <h2 className="num">
        {ok ? tx(`${k.tokenCount.toLocaleString("en-US")} 只美股和 ETF，`, `${k.tokenCount.toLocaleString("en-US")} US stocks and ETFs`) : tx("美股和 ETF，", "US stocks and ETFs")}
        <br />
        {tx("已经上链。", "are already onchain.")}
      </h2>
      <div>
        <div className="band-nums">
          <p><b className="num">{ok ? big(k.tokenCap, en) : "—"}</b><span>{tx("代币总市值", "Token market cap")}</span></p>
          <p><b className="num">{ok ? big(k.tokenVol, en) : "—"}</b><span>{ok ? tx(`最活跃的 ${k.tokenVolCount.toLocaleString("en-US")} 个，一天成交`, `One day's volume, top ${k.tokenVolCount.toLocaleString("en-US")}`) : tx("一天成交", "One day's volume")}</span></p>
        </div>
        <small className="source">{tx(`数据：CoinGecko，${d.getMonth() + 1} 月 ${d.getDate()} 日`, `Data: CoinGecko, ${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}`)}</small>
      </div>
    </section>
  );
}

function Versions() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, CASE);
  const time = useTimeLabel();
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const res = hourly(m, CASE, 50000);
  const rows = res.rows.filter((r) => r.reason !== "whitelist");
  const listed = !!(s.stock && s.stock.px > 0);
  const base = listed ? s.stock!.px : s.ref;
  if (!base || rows.length < 2 || m.settled === false) return null;
  const devs = rows.map((r) => (r.price / base - 1) * 100);
  const hi = Math.max(...devs);
  const sym = (iss: string) => s.versions.find((v) => v.iss === iss)?.sym ?? "";
  const name = en ? s.en : s.cn;
  const list = rows.map((r) => r.issuer).join(tx("、", ", "));
  const vs = listed ? tx("正股", "the stock") : tx("参考价", "reference");
  return (
    <section className="home-section versions">
      <div>
        <h2>{tx("一只股票，好几个价格", "One stock, several prices")}</h2>
        <p>
          {tx(
            `同一只${name}，${list} 各发了一种代币。它们在不同的池子里交易，价格各走各的。最贵的那家，比${vs}高出 ${hi.toFixed(1)}%。`,
            `${name} comes as tokens from ${list}. Each trades in its own pools at its own price. The priciest is ${hi.toFixed(1)}% above ${vs}.`,
          )}
        </p>
        {look && look.fakes > 0 && (
          <p>
            {tx(
              `这里只列发行方的官方合约。在 Jupiter 搜「${s.tic}」，前 ${look.shown} 个结果里另有 ${look.fakes} 个同名代币，与${name}无关。`,
              `Only issuers' official contracts are listed. Searching "${s.tic}" on Jupiter, ${look.fakes} of the top ${look.shown} results are unrelated namesakes.`,
            )}
          </p>
        )}
      </div>
      <div className="version-stack">
        <div className="version-head">
          <StockMark tic={s.tic} size={44} />
          <span>
            <span><b className="num">{s.tic}</b> {name}</span>
            <small className="num">{listed ? tx(`${venueName(s.stock?.exchange, en)}正股 ${cash(base, 2)}`, `${venueName(s.stock?.exchange, en)} ${cash(base, 2)}`) : tx(`参考价 ${cash(base, 2)}`, `Reference ${cash(base, 2)}`)}</small>
          </span>
        </div>
        <div className="version-cards">
          {rows.map((r, i) => (
            <div className={"card" + (devs[i] === hi && hi >= 1 ? " warn" : "")} key={r.issuer}>
              <p><TokenIcon mint={r.mint} issuer={r.issuer} size={28} />{r.issuer}<small className="num">{sym(r.issuer)}</small></p>
              <b className="num">{cash(r.price, 2)}</b>
              <small>{devs[i] >= 0 ? tx(`比${vs}高 ${devs[i].toFixed(1)}%`, `${devs[i].toFixed(1)}% above ${vs}`) : tx(`比${vs}低 ${Math.abs(devs[i]).toFixed(1)}%`, `${Math.abs(devs[i]).toFixed(1)}% below ${vs}`)}</small>
            </div>
          ))}
        </div>
        <small className="source">{tx(`买 $50,000 时每枚的报价，${time}`, `Price per token when buying $50,000. ${time}`)}</small>
      </div>
    </section>
  );
}

function FourThings() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, CASE);
  const name = en ? s.en : s.cn;
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const open = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const at10 = hourly(m, CASE, 10000);
  const costs = AMOUNTS.map((n) => hourly(m, CASE, n).costUsd);
  const maxCost = Math.max(1, ...costs.map((c) => c ?? 0));
  const at50 = hourly(m, CASE, 50000);
  const base = s.stock && s.stock.px > 0 ? s.stock.px : null;
  const priciest = at50.rows.filter((r) => r.reason !== "whitelist").sort((a, b) => b.price - a.price)[0];
  const dev = priciest && base ? (priciest.price / base - 1) * 100 : null;
  if (m.settled === false) return null;
  return (
    <section className="home-section">
      <h2>{tx("比价时，我们替你看四件事", "Four things we check for you")}</h2>
      <div className="four-grid">
        <article className="card thing">
          <ul className="mini-rows">
            {open.map((v) => (
              <li key={v.mint}><span>{v.sym}</span><span className="num">{v.mint.slice(0, 4)}…{v.mint.slice(-4)}</span></li>
            ))}
            {look && look.fakes > 0 && <li className="dim"><span>{tx(`另有 ${look.fakes} 个同名`, `${look.fakes} namesakes`)}</span><span>{tx("不收录", "Not listed")}</span></li>}
          </ul>
          <h3>{tx("认准正版", "Only the real ones")}</h3>
          <p>{tx("只比发行方的官方合约，同名代币一概不收。", "Only issuers' official contracts; namesakes never make the list.")}</p>
        </article>
        <article className="card thing">
          <ul className="mini-rows">
            {at10.rows.filter((r) => r.reason !== "whitelist").slice(0, 3).map((r) => (
              <li key={r.issuer} className={r === at10.best ? "best" : ""}><span>{r.issuer}</span><b className="num">{tokens(r.shares)} {tx("枚", "tokens")}</b></li>
            ))}
          </ul>
          <h3>{tx("去哪家买", "Where to buy")}</h3>
          <p>{tx("同时问遍每一家，挑到手最多的那家。", "We ask every issuer at once and pick the one that gives you the most.")}</p>
        </article>
        <article className="card thing">
          <ul className="size-bars">
            {AMOUNTS.map((n, i) => (
              <li key={n}>
                <span className="num">{short(n)}</span>
                <i style={{ width: `${Math.max(2, ((costs[i] ?? 0) / maxCost) * 100)}%` }} />
                <b className="num">{costs[i] == null ? "—" : usd(costs[i]!)}</b>
              </li>
            ))}
          </ul>
          <h3>{tx("买多少", "How much")}</h3>
          <p>
            {costs[0] != null && costs[2] != null
              ? tx(`金额越大，选错越贵。${name}买 $1,000 差 ${usd(costs[0])}，买 $50,000 差 ${usd(costs[2])}。`, `The bigger the order, the more a wrong pick costs: ${usd(costs[0])} at $1,000, ${usd(costs[2])} at $50,000.`)
              : tx("金额越大，选错越贵。", "The bigger the order, the more a wrong pick costs.")}
          </p>
        </article>
        <article className="card thing">
          {priciest && base && dev != null ? (
            <dl className="mini-price">
              <dt>{tx(`${priciest.issuer} 报价`, `${priciest.issuer} quote`)}</dt><dd className="num">{cash(priciest.price, 2)}</dd>
              <dt>{tx(`${venueName(s.stock?.exchange, en)}正股`, `${venueName(s.stock?.exchange, en)} price`)}</dt><dd className="num">{cash(base, 2)}</dd>
              <dt>{dev >= 0 ? tx("贵了", "Pricier by") : tx("便宜了", "Cheaper by")}</dt>
              <dd className={"num" + (dev >= 1 ? " warn" : "")}>{Math.abs(dev).toFixed(1)}%</dd>
            </dl>
          ) : null}
          <h3>{tx("贵不贵", "Is it pricey")}</h3>
          <p>{tx("拿报价和正股价对一对，偏贵就提醒你。", "We check each quote against the stock price and flag the expensive ones.")}</p>
        </article>
      </div>
    </section>
  );
}

function Board() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const time = useTimeLabel();
  const rows = m.stocks
    .map((s) => {
      const r = hourly(m, s.tic, 10000);
      const open = r.rows.filter((x) => x.reason !== "whitelist");
      if (!r.best || open.length < 2 || r.costUsd == null) return null;
      const worst = [...open].sort((a, b) => a.shares - b.shares)[0];
      return { s, best: r.best.issuer, worst: worst.issuer, cost: r.costUsd };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 5);
  if (!rows.length || m.settled === false) return null;
  const max = Math.max(...rows.map((r) => r.cost));
  return (
    <section className="home-section board">
      <div className="board-head">
        <h2>{tx("今日差价榜", "Today's spread board")}</h2>
        <small className="source">{tx(`买 $1 万选错一家少拿多少，${time}`, `What a wrong pick costs on $10K. ${time}`)}</small>
      </div>
      <div className="card board-card table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tx("股票", "Stock")}</th>
              <th>{tx("到手最多", "Most tokens")}</th>
              <th>{tx("到手最少", "Fewest tokens")}</th>
              <th>{tx("选错少拿", "Wrong pick costs")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.s.tic}>
                <th scope="row"><span className="stock-cell"><StockMark tic={r.s.tic} size={28} /><span><b className="num">{r.s.tic}</b><small>{en ? r.s.en : r.s.cn}</small></span></span></th>
                <td><span className="issuer-cell"><IssuerMark issuer={r.best} size={24} />{r.best}</span></td>
                <td><span className="issuer-cell muted"><IssuerMark issuer={r.worst} size={24} />{r.worst}</span></td>
                <td><span className="cost"><b className="num">{usd(r.cost)}</b><span className="track"><i style={{ width: `${Math.max(3, (r.cost / max) * 100)}%` }} /></span></span></td>
                <td className="go"><button className="small" onClick={() => go("/trade", { symbol: r.s.tic, amount: 10000 })}>{tx("去比价", "Compare")}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a className="text-link" href="#/market?view=compare" onClick={(e) => (e.preventDefault(), go("/market", { view: "compare", amount: 10000 }))}>{tx(`看全部 ${m.stocks.length} 只`, `See all ${m.stocks.length}`)}</a>
    </section>
  );
}
