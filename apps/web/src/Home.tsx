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
              "苹果、英伟达、标普 500，如今都能在链上买到。只是同一只股票，有好几家在发，散在好几个池子里，还混着冒名的代币。哪里值得买，交给我们。",
              "Apple, Nvidia, the S&P 500. All onchain now. But every stock comes from several issuers, trades across several pools and hides among lookalikes. Where it's worth buying, leave to us.",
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
            <button className="primary" disabled={typed === null} onClick={() => go("/trade", { symbol })}>{tx("去比价", "Compare now")}</button>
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
        <p><Wallet size={20} aria-hidden="true" />{tx("你的钱包，始终只属于你。", "Your wallet stays yours.")}</p>
        <p><ArrowLeftRight size={20} aria-hidden="true" />{tx("每一个报价，都来自 Jupiter 实时询价。", "Every quote, live from Jupiter.")}</p>
        <p><ShieldCheck size={20} aria-hidden="true" />{tx("只认正版。冒名代币，一律排除。", "Official tokens only. Lookalikes never make it in.")}</p>
      </section>

      <section className="card agent-banner split">
        <div>
          <h2>{tx("下一位买家，可能是 AI。", "The next buyer may be an AI.")}</h2>
          <p>{tx("Worthwhere 现已支持 MCP。你的 Agent 只需问一句，就知道哪里值得买。", "Worthwhere now speaks MCP. Your agent asks once, and knows where it's worth buying.")}</p>
          <button className="primary" onClick={() => go("/agent")}>{tx("了解 Agent 接入", "Connect an agent")}</button>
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
      {`compare_stock_quote("${CASE}", 50000)\n`}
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
        <li>{tx("几十美元，就能起买。", "From a few dollars.")}</li>
        <li>{tx("全天候交易，周末也不停。", "Trades around the clock. Weekends too.")}</li>
        <li>{tx("每一枚，都有一股真实股票托管。", "Every token, backed by a real share.")}</li>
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
        <h2>{tx("同一只股票，不止一个版本。", "One stock. Several versions.")}</h2>
        <p>
          {tx(
            `${name}在链上有 ${rows.length} 个正版，分别由 ${list} 发行，就像同一只股票，挂在不同的券商。价格也各不相同。最贵的一家，比${vs}高出 ${hi.toFixed(1)}%。`,
            `${name} has ${rows.length} real onchain versions, issued by ${list}, like one stock held at different brokers. Each trades on its own, at its own price: the priciest is ${hi.toFixed(1)}% above ${vs}.`,
          )}
        </p>
        {look && look.fakes > 0 && (
          <p>
            {tx(
              `还有不少代币，冒用 ${s.tic} 的名字。在 Jupiter 搜「${s.tic}」，前 ${look.shown} 个结果里，${look.fakes} 个与${name}毫无关系。在这里，你只会看到正版。`,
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
      <h2>{tx("下单之前，四件事替你确认好。", "Four things, checked before you buy.")}</h2>
      <div className="four-grid">
        <article className="card thing">
          <ul className="mini-rows">
            {open.map((v) => (
              <li key={v.mint}><span>{v.sym}</span><span className="num">{v.mint.slice(0, 4)}…{v.mint.slice(-4)}</span></li>
            ))}
            {look && look.fakes > 0 && <li className="dim"><span>{tx(`另有 ${look.fakes} 个同名`, `${look.fakes} namesakes`)}</span><span>{tx("不收录", "Not listed")}</span></li>}
          </ul>
          <h3>{tx("只认正版", "Only the real ones")}</h3>
          <p>{tx("只比较发行方的官方合约。同名代币，一律排除。", "Only issuers' official contracts. Namesakes never make the list.")}</p>
        </article>
        <article className="card thing">
          <ul className="mini-rows">
            {at10.rows.filter((r) => r.reason !== "whitelist").slice(0, 3).map((r) => (
              <li key={r.issuer} className={r === at10.best ? "best" : ""} style={issuerVar(r.issuer)}><span><IssuerMark issuer={r.issuer} size={18} />{r.issuer}</span><b className="num">{tokens(r.shares)} {tx("枚", "tokens")}</b></li>
            ))}
          </ul>
          <h3>{tx("哪家最值", "Who gives most")}</h3>
          <p>{tx("每一家同时询价。到手最多的那家，胜出。", "Every issuer, asked at once. The most tokens wins.")}</p>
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
          <p>{tx("每个报价都与正股价对照。偏贵了，会先告诉你。", "Every quote, held against the real share price. If it runs rich, you'll know first.")}</p>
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
                <td className="go"><button className="small" onClick={() => go("/trade", { symbol: r.s.tic })}>{tx("去比价", "Compare")}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a className="text-link" href="#/market?view=compare" onClick={(e) => (e.preventDefault(), go("/market", { view: "compare", amount: 10000 }))}>{tx(`看全部 ${m.stocks.length} 只`, `See all ${m.stocks.length}`)}</a>
    </section>
  );
}
