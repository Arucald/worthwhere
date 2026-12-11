import React, { lazy, Suspense, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, ShieldCheck, Wallet } from "lucide-react";
import { rankQuotes, RESTRICTED } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, big, tokens, useNow, go, IssuerMark, StockMark, TokenIcon, issuerVar, Count, useSeen, Spark, Delta } from "./core";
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
        <div className="hero-aurora" aria-hidden="true" />
        <div className="home-hero-copy">
          <h1>
            {tx("在链上买美股，", "Buy US stocks onchain.")}
            <br />
            {tx("第一次就买对。", "Get it right the first time.")}
          </h1>
          <p className="intro">
            {tx(
              "苹果、英伟达、标普 500 都有了链上版本：用 USDC 就能买，几十美元起，美股休市也照样成交。同一只股票有好几家机构在发，又分散在好几个交易池里，还混着冒名的代币。我们只列正版，替你问遍每一家、每个池子。",
              "Apple, Nvidia and the S&P 500 now trade onchain: buy with USDC, from a few dollars, even when Wall Street is closed. Several firms issue each stock, each trades in several pools, and lookalikes borrow the names; we list only the real ones and ask every issuer and every pool for you.",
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
                : rows.map((r, i) => {
                    const wl = r.reason === "whitelist";
                    const warn = !wl && !res!.close && (!r.eligible || r === res!.worst) && r !== res!.best;
                    const note = wl ? "" : r.eligible ? "" : reasonText(r, tx);
                    return (
                      <li key={(run?.id ?? "") + r.issuer} className={"in " + (r === res!.best ? "best " : "") + (wl ? "off" : "")} style={{ ...issuerVar(r.issuer), ["--i" as string]: i }}>
                        <IssuerMark issuer={r.issuer} size={30} />
                        <span className="who">
                          {r.issuer}
                          {note && <small>{note}</small>}
                        </span>
                        <b className="num">{wl ? tokens(r.shares) : <Count value={r.shares} fmt={tokens} from={r.shares * 0.9} ms={650 + i * 120} />} {tx("枚", "tokens")}</b>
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
            <button className="primary" disabled={typed === null} onClick={() => go("/trade", { symbol, amount: typed ?? undefined, run: typed ? 1 : undefined })}>{tx("去比价", "Compare now")}</button>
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
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const d = new Date(m.asOf);
  const ok = m.settled !== false;
  const sol = m.solana ? { ...m.solana, tokens: m.stocks.reduce((n, x) => n + x.versions.filter((v) => !RESTRICTED.has(v.iss)).length, 0) } : null;
  return (
    <section className="home-band">
      <div className="band-lead">
      <h2 className="num">
        {ok && sol ? tx(`在 Solana 上，${m.stocks.length} 只热门美股`, `On Solana, ${m.stocks.length} popular US stocks`) : tx("在 Solana 上，热门美股", "On Solana, popular US stocks")}
        <br />
        {ok && sol ? tx(`已经有 ${sol.tokens} 个正版代币。`, `already have ${sol.tokens} official tokens.`) : tx("已经有了正版代币。", "already have official tokens.")}
      </h2>
      <ul className="band-facts">
        <li>{tx("用 USDC 买，几十美元起", "Bought with USDC, from a few dollars")}</li>
        <li>{tx("一周 7 天、一天 24 小时都能成交", "Trades 24 hours a day, 7 days a week")}</li>
        <li>{tx("发行机构按 1 枚对 1 股托管真股票", "Issuers hold one real share per token")}</li>
      </ul>
      </div>
      <div>
        <div className="band-nums">
          <p><b className="num">{ok && sol ? big(sol.liq, en) : "—"}</b><span>{tx("池子里的流动性", "Pool liquidity")}</span></p>
          <p><b className="num">{ok && sol ? big(sol.vol24, en) : "—"}</b><span>{ok && sol ? tx(`过去 24 小时成交，分布在 ${sol.venues} 个交易场所`, `Traded in 24h across ${sol.venues} venues`) : tx("过去 24 小时成交", "Traded in 24h")}</span></p>
        </div>
        <small className="source">{tx(`数据：CoinGecko 链上数据，${d.getMonth() + 1} 月 ${d.getDate()} 日`, `Data: CoinGecko onchain, ${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}`)}</small>
      </div>
    </section>
  );
}

function Versions() {
  const [seenRef, seen] = useSeen<HTMLElement>();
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
    <section ref={seenRef} className={"home-section versions grow" + seen}>
      <div>
        <h2>{tx("同一只股票，好几个版本", "One stock, several versions")}</h2>
        <p>
          {tx(
            `${name}在链上有 ${rows.length} 个正版，由 ${list} 分别发行，就像同一只股票挂在不同的券商。它们各自成交，价格也不一样：最贵的那家，比${vs}高 ${hi.toFixed(1)}%。`,
            `${name} has ${rows.length} real onchain versions, issued by ${list}, like one stock held at different brokers. Each trades on its own, at its own price: the priciest is ${hi.toFixed(1)}% above ${vs}.`,
          )}
        </p>
        {look && look.fakes > 0 && (
          <p>
            {tx(
              `还有不少代币冒用 ${s.tic} 的名字：在 Jupiter 搜「${s.tic}」，前 ${look.shown} 个结果里有 ${look.fakes} 个与${name}无关。这里只列正版。`,
              `Plenty of tokens borrow the ${s.tic} name: searching "${s.tic}" on Jupiter, ${look.fakes} of the top ${look.shown} results have nothing to do with ${name}. We list only the real ones.`,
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
            <div className={"card" + (devs[i] === hi && hi >= 1 ? " warn" : "")} key={r.issuer} style={issuerVar(r.issuer)}>
              <p><TokenIcon mint={r.mint} issuer={r.issuer} size={28} />{r.issuer}<small className="num">{sym(r.issuer)}</small></p>
              <b className="num">{cash(r.price, 2)}</b>
              <span className="ver-trend"><Spark data={s.versions.find((v) => v.iss === r.issuer)?.spark} w={120} h={26} /><Delta v={s.versions.find((v) => v.iss === r.issuer)?.chg24} /></span>
              <span className="dev-track" aria-hidden="true"><i style={{ width: `${Math.max(3, (Math.abs(devs[i]) / Math.max(1, Math.abs(hi), ...devs.map(Math.abs))) * 100)}%` }} /></span>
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
  const [seenRef, seen] = useSeen<HTMLElement>();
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
    <section ref={seenRef} className={"home-section grow" + seen}>
      <h2>{tx("下单前，我们替你核对四件事", "Four checks before you buy")}</h2>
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
              <li key={r.issuer} className={r === at10.best ? "best" : ""} style={issuerVar(r.issuer)}><span><IssuerMark issuer={r.issuer} size={18} />{r.issuer}</span><b className="num">{tokens(r.shares)} {tx("枚", "tokens")}</b></li>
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
  const [seenRef, seen] = useSeen<HTMLElement>();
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
    <section ref={seenRef} className={"home-section board grow" + seen}>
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
                <td><span className="cost"><b className="num">{usd(r.cost)}</b><span className="track" style={issuerVar(r.worst)}><i style={{ width: `${Math.max(3, (r.cost / max) * 100)}%` }} /></span></span></td>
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
