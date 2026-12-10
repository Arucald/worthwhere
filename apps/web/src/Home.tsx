import React, { lazy, Suspense, useContext, useMemo, useState } from "react";
import { ArrowLeftRight, ShieldCheck, Wallet } from "lucide-react";
import { rankQuotes } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, big, tokens, useNow, go, IssuerMark, StockMark } from "./core";
import { useMarket, findStock, bucketQuotes, quoteTime, type MarketData } from "./marketData";
import { verdict, rowTag, reasonText } from "./verdicts";

const Prism = lazy(() => import("./Prism"));
/** Stocks in the hero example. Each one is shown only when the hourly data has it. */
const HERO_STOCKS = ["AAPL", "GOOGL", "AMZN", "NVDA"];
const AMOUNTS = [1000, 10000, 50000];
/** The stock used to explain "one stock, several prices" and the three cards. */
const CASE = "AAPL";
const short = (n: number) => `$${n / 1000}K`;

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
  const [amount, setAmount] = useState(50000);
  const s = findStock(m, symbol);
  const res = useMemo(() => hourly(m, symbol, amount), [m, symbol, amount]);
  const v = verdict(res, tx);
  const time = useTimeLabel();
  const name = en ? s.en : s.cn;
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
              "同一只美股，Solana 上有好几家发的代币。买得少，差几毛钱；买得多，可能差上千美元。下单前，我们替你把每一家都问一遍。",
              "The same US stock comes as tokens from several issuers on Solana. On a small order the gap is pennies; on a big one it can be over a thousand dollars. Before you trade, we ask every one of them for you.",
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
                  <button key={n} role="radio" aria-checked={n === amount} className="num" onClick={() => setAmount(n)}>
                    {short(n)}
                  </button>
                ))}
              </div>
            </div>
            <p className="example-head">{tx(`买 ${cash(amount)} ${name}，每家给你`, `Buy ${cash(amount)} of ${name} and each issuer gives you`)}</p>
            {res.rows.length ? (
              <ul className="example-rows" aria-live="polite">
                {res.rows.map((r) => {
                  const wl = r.reason === "whitelist";
                  const warn = !wl && !res.close && (!r.eligible || r === res.worst) && r !== res.best;
                  const note = wl ? "" : r.eligible ? "" : reasonText(r, tx);
                  return (
                    <li key={r.issuer} className={(r === res.best ? "best " : "") + (wl ? "off" : "")}>
                      <IssuerMark issuer={r.issuer} size={30} />
                      <span className="who">
                        {r.issuer}
                        {note && <small>{note}</small>}
                      </span>
                      <b className="num">{tokens(r.shares)} {tx("枚", "tokens")}</b>
                      <span className={"tag" + (warn ? " warn" : "")}>{wl ? tx("要开户才能买", "Needs an account") : rowTag(r, res, tx)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="example-empty">{tx("这个金额还没有报价，换一个金额看看。", "No quotes at this amount yet. Try another one.")}</p>
            )}
            {res.rows.length > 0 && (
              <div className="example-verdict">
                <p>{v.head}</p>
                {v.sub && <small>{v.sub}</small>}
              </div>
            )}
            <small className={"source" + (m.mode === "live" ? "" : " warn")}>{time}</small>
          </div>
          <div className="actions">
            <button className="primary" onClick={() => go("/trade", { symbol, amount })}>{tx("去比价", "Compare now")}</button>
            <button onClick={() => go("/agent")}>{tx("接入 AI Agent", "For AI agents")}</button>
          </div>
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism rows={res.rows.filter((r) => r.reason !== "whitelist")} completed english={en} cycle={amount + symbol.charCodeAt(0)} />
          </Suspense>
        </div>
      </section>

      <Onchain />
      <Versions />
      <ThreeThings />

      <section className="home-trust">
        <p><Wallet size={20} aria-hidden="true" />{tx("不连你的钱包，不碰你的钱", "We never touch your wallet or money")}</p>
        <p><ArrowLeftRight size={20} aria-hidden="true" />{tx("报价都来自 Jupiter，现问现报", "Every quote comes from Jupiter, asked live")}</p>
        <p><ShieldCheck size={20} aria-hidden="true" />{tx("现在是模拟交易，下单不花真钱", "Trading is simulated for now: no real money")}</p>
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
  if (!r.best) return null;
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
  return (
    <section className="home-band">
      <h2 className="num">
        {tx(`${k.tokenCount.toLocaleString("en-US")} 只美股和 ETF，`, `${k.tokenCount.toLocaleString("en-US")} US stocks and ETFs`)}
        <br />
        {tx("已经上链。", "are already onchain.")}
      </h2>
      <div>
        <div className="band-nums">
          <p><b className="num">{big(k.tokenCap, en)}</b><span>{tx("代币总市值", "Token market cap")}</span></p>
          <p><b className="num">{big(k.tokenVol, en)}</b><span>{tx(`最活跃的 ${k.tokenVolCount.toLocaleString("en-US")} 个，一天成交`, `One day's volume, top ${k.tokenVolCount.toLocaleString("en-US")}`)}</span></p>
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
  const res = hourly(m, CASE, 50000);
  const rows = res.rows.filter((r) => r.reason !== "whitelist");
  if (!s.ref || rows.length < 2) return null;
  const devs = rows.map((r) => (r.price / s.ref! - 1) * 100);
  const hi = Math.max(...devs);
  const sym = (iss: string) => s.versions.find((v) => v.iss === iss)?.sym ?? "";
  const name = en ? s.en : s.cn;
  const list = rows.map((r) => r.issuer).join(tx("、", ", "));
  return (
    <section className="home-section versions">
      <div>
        <h2>{tx("一只股票，好几个价格", "One stock, several prices")}</h2>
        <p>
          {tx(
            `同一只${name}，${list} 各发了一种代币。它们在不同的池子里交易，价格各走各的。最贵的那家，比参考价高出 ${hi.toFixed(1)}%。`,
            `${name} comes as tokens from ${list}. Each trades in its own pools at its own price. The priciest is ${hi.toFixed(1)}% above reference.`,
          )}
        </p>
      </div>
      <div className="version-stack">
        <div className="version-head">
          <StockMark tic={s.tic} size={44} />
          <span><span><b className="num">{s.tic}</b> {name}</span><small className="num">{tx("参考价", "Reference")} {cash(s.ref, 2)}</small></span>
        </div>
        <div className="version-cards">
          {rows.map((r, i) => (
            <div className={"card" + (devs[i] === hi && hi >= 1 ? " warn" : "")} key={r.issuer}>
              <p><IssuerMark issuer={r.issuer} size={26} />{r.issuer}<small className="num">{sym(r.issuer)}</small></p>
              <b className="num">{cash(r.price, 2)}</b>
              <small>{devs[i] >= 0 ? tx(`比参考价高 ${devs[i].toFixed(1)}%`, `${devs[i].toFixed(1)}% above reference`) : tx(`比参考价低 ${Math.abs(devs[i]).toFixed(1)}%`, `${Math.abs(devs[i]).toFixed(1)}% below reference`)}</small>
            </div>
          ))}
        </div>
        <small className="source">{tx(`买 $50,000 时每枚的报价，${time}`, `Price per token when buying $50,000. ${time}`)}</small>
      </div>
    </section>
  );
}

function ThreeThings() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, CASE);
  const name = en ? s.en : s.cn;
  const at10 = hourly(m, CASE, 10000);
  const costs = AMOUNTS.map((n) => hourly(m, CASE, n).costUsd);
  const maxCost = Math.max(1, ...costs.map((c) => c ?? 0));
  const at50 = hourly(m, CASE, 50000);
  const priciest = at50.rows.filter((r) => r.reason !== "whitelist" && r.deviation != null).sort((a, b) => b.deviation! - a.deviation!)[0];
  return (
    <section className="home-section">
      <h2>{tx("比价时，我们替你看三件事", "Three things we check for you")}</h2>
      <div className="three-grid">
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
              ? tx(`金额越大，选错越贵。${name}买 $1,000 差 ${usd(costs[0])}，买 $50,000 差 ${usd(costs[2])}。`, `The bigger the order, the more a wrong pick costs. On ${name} it's ${usd(costs[0])} at $1,000 and ${usd(costs[2])} at $50,000.`)
              : tx("金额越大，选错越贵。", "The bigger the order, the more a wrong pick costs.")}
          </p>
        </article>
        <article className="card thing">
          {priciest && s.ref ? (
            <dl className="mini-price">
              <dt>{tx(`${priciest.issuer} 报价`, `${priciest.issuer} quote`)}</dt><dd className="num">{cash(priciest.price, 2)}</dd>
              <dt>{tx("参考价", "Reference")}</dt><dd className="num">{cash(s.ref, 2)}</dd>
              <dt>{priciest.deviation! >= 0 ? tx("贵了", "Pricier by") : tx("便宜了", "Cheaper by")}</dt>
              <dd className={"num" + (priciest.deviation! >= 1 ? " warn" : "")}>{Math.abs(priciest.deviation!).toFixed(1)}%</dd>
            </dl>
          ) : null}
          <h3>{tx("贵不贵", "Is it pricey")}</h3>
          <p>{tx("拿报价和参考价对一对，偏贵就提醒你。", "We check each quote against the reference and flag the expensive ones.")}</p>
        </article>
      </div>
    </section>
  );
}
