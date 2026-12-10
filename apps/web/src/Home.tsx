import React, { lazy, Suspense, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, ShieldCheck, Wallet } from "lucide-react";
import { rankQuotes, RESTRICTED, colors } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, big, tokens, useNow, go, IssuerMark } from "./core";
import { useMarket, findStock, bucketQuotes, quoteTime, type MarketData } from "./marketData";
import { useQuotes, MIN_AMOUNT, MAX_AMOUNT } from "./live";
import { useLookalikes } from "./lookalikes";
import { venueName } from "./stockPrice";

const Prism = lazy(() => import("./Prism"));
/** Stocks in the hero example. Each one is shown only when the hourly data has it. */
const HERO_STOCKS = ["NVDA", "AAPL", "TSLA", "SPY"];
const PRESETS = [1000, 10000, 50000];
function parseAmount(t: string) {
  const n = Number(t.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= MIN_AMOUNT && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : null;
}
/** The stock used for "one stock, several prices" and the agent sample. */
const CASE = "AAPL";

/** Ranked hourly quotes for one stock at one of the three amounts. Real Jupiter quotes from the refresh, not live. */
function hourly(m: MarketData, tic: string, amount: number) {
  return rankQuotes(bucketQuotes(m, tic, amount));
}
function useClock() {
  const m = useMarket(), en = useContext(Lang), now = useNow(60000);
  return quoteTime(m, en, now);
}
const nameOf = (s: { cn: string; en: string }, en: boolean) => (en ? s.en : s.cn);

export default function Home() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const clock = useClock();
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
  const res = !loading ? run!.ranked : null;
  const asked = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const back = run ? run.issuers.filter((x) => x.state === "ok").length : 0;
  const best = res?.best ?? null;
  return (
    <main className="home">
      <section className="home-hero">
        <div className="home-hero-copy">
          <h1>
            {tx("链上美股，", "Onchain US stocks.")}
            <br />
            {tx("比比看再交易。", "Compare, then trade.")}
          </h1>
          <p className="intro">
            {tx(
              "同一只美股，Solana 上有好几家发行的代币，也混着冒名的。我们只比正版，替你找到最划算的那一家。",
              "The same US stock comes as tokens from several issuers on Solana, alongside lookalikes. We compare only the real ones and find you the best deal.",
            )}
          </p>
          <div className="ask">
            <div className="ask-row" role="group" aria-label={tx("股票", "Stock")}>
              {stocks.map((t) => (
                <button key={t} className="chip num" aria-pressed={t === symbol} onClick={() => setSymbol(t)}>{t}</button>
              ))}
            </div>
            <div className="ask-row" role="group" aria-label={tx("金额", "Amount")}>
              {PRESETS.map((n) => (
                <button key={n} className="chip num" aria-pressed={!custom && typed === n} onClick={() => (setCustom(""), setText(String(n)))}>{cash(n)}</button>
              ))}
              <label className={"chip amount-chip" + (custom ? " on" : "") + (custom && typed === null ? " invalid" : "")}>
                <span className="sr-only">{tx("其他金额（USDC）", "Other amount (USDC)")}</span>
                <span aria-hidden="true">$</span>
                <input className="num" inputMode="decimal" autoComplete="off" placeholder={tx("其他金额", "Other")} value={custom}
                  onChange={(e) => { setCustom(e.target.value); setText(e.target.value || "10000"); }} aria-invalid={!!custom && typed === null} />
              </label>
            </div>
          </div>
          <div className="quote-card">
            <div className="quote-head">
              <span>
                {loading
                  ? tx(`正在向 ${asked.length} 家发行方询价`, `Asking ${asked.length} issuers`)
                  : tx(`买 ${typed ? cash(typed) : ""} ${s.tic}，问了 ${asked.length} 家`, `Buying ${typed ? cash(typed) : ""} of ${s.tic}, asked ${asked.length}`)}
              </span>
              <span className="num">{loading ? `${back} / ${asked.length}` : run!.source === "live" ? tx("报价来自 Jupiter", "Quotes from Jupiter") : tx(`${clock} 的报价`, `Quotes from ${clock}`)}</span>
            </div>
            <ul className="quote-rows">
              {asked.map((v) => {
                const r = res?.rows.find((x) => x.issuer === v.iss) ?? run?.ranked.rows.find((x) => x.issuer === v.iss);
                return (
                  <li key={v.iss} className={r && r === best ? "best" : ""}>
                    <i className="dot" style={{ background: colors[v.iss] }} />
                    <span>{v.iss}</span>
                    <b className="num">{r ? `${tokens(r.shares)} ${tx("股", "sh")}` : loading ? <em>{tx("询价中", "Quoting")}</em> : "—"}</b>
                  </li>
                );
              })}
            </ul>
            {res && (
              <p className="quote-verdict">
                {typed === null
                  ? tx(`填 ${cash(MIN_AMOUNT)} 到 ${cash(MAX_AMOUNT)} 之间的金额`, `Enter ${cash(MIN_AMOUNT)} to ${cash(MAX_AMOUNT)}`)
                  : !best
                    ? tx("这次没有一家值得推荐", "None worth recommending this time")
                    : res.close
                      ? tx(`各家差不到 ${usd(Math.max(0.01, res.costUsd ?? 0))}，选哪家都行`, `Less than ${usd(Math.max(0.01, res.costUsd ?? 0))} apart. Any is fine.`)
                      : res.second
                        ? tx(`去 ${best.issuer}，比第二名多拿 ${usd(res.gapUsd ?? 0)}`, `Go with ${best.issuer}: ${usd(res.gapUsd ?? 0)} more than the runner-up`)
                        : tx(`去 ${best.issuer}`, `Go with ${best.issuer}`)}
              </p>
            )}
          </div>
          <div className="actions">
            <button className="primary" disabled={typed === null} onClick={() => go("/trade", { symbol, amount: typed ?? undefined })}>{tx("去买这一单", "Buy this one")}</button>
            <button onClick={() => go("/agent")}>{tx("接入 AI Agent", "For AI agents")}</button>
          </div>
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism rows={(res?.rows ?? []).filter((r) => r.reason !== "whitelist")} completed={!!res} english={en} cycle={(amount ?? 0) + symbol.charCodeAt(0)} />
          </Suspense>
        </div>
      </section>

      <Trend />
      <Versions />
      <Checks />
      <Board />

      <section className="home-trust">
        <p><Wallet size={20} aria-hidden="true" />{tx("比赛版为模拟交易，正式版用你自己的钱包签名", "Simulated for the contest; the live version signs with your own wallet")}</p>
        <p><ArrowLeftRight size={20} aria-hidden="true" />{tx("通过 Jupiter 成交，代币直接进你的钱包", "Fills through Jupiter, tokens go straight to your wallet")}</p>
        <p><ShieldCheck size={20} aria-hidden="true" />{tx("我们不托管资金，也不经手私钥", "We never hold funds or keys")}</p>
      </section>

      <section className="card agent-banner split">
        <div>
          <h2>{tx("下一位买家，可能是 AI", "The next buyer may be an AI")}</h2>
          <p>{tx("同一套比价做成按次付费的接口。AI Agent 付 0.01 USDC，就能拿到哪家最划算，以及一笔可以直接签名的交易。", "The same comparison as a pay-per-call API. An AI agent pays 0.01 USDC and gets the best issuer plus a transaction ready to sign.")}</p>
          <button className="primary" onClick={() => go("/agent")}>{tx("查看接口文档", "Read the API docs")}</button>
        </div>
        <AgentSample />
      </section>
    </main>
  );
}

function AgentSample() {
  const m = useMarket(), tx = useTx();
  const r = hourly(m, CASE, 10000);
  if (!r.best) return null;
  return (
    <pre className="code num">
      {`GET /v1/quote?symbol=${CASE}&amount=10000\n`}
      <span className="bad">{tx("← 402  需要支付 0.01 USDC\n", "← 402  payment required: 0.01 USDC\n")}</span>
      {tx("→ 付款后重发\n", "→ retry with payment\n")}
      <span className="ok">{tx(`← 200  best: ${r.best.issuer.toLowerCase()}，到手 ${tokens(r.best.shares)} 股`, `← 200  best: ${r.best.issuer.toLowerCase()}, ${tokens(r.best.shares)} shares`)}</span>
    </pre>
  );
}

function Trend() {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), k = m.kpis;
  const ok = m.settled !== false;
  const d = new Date(m.asOf);
  return (
    <section className="trend">
      <h2>
        {tx("交易所刚把美股延长到每天 23 小时。", "Exchanges just stretched US trading to 23 hours a day.")}
        <br />
        {tx("链上的美股，早已全天候交易。", "Onchain, US stocks never stopped.")}
      </h2>
      <div className="stats">
        <div className="stat-card"><b className="num">{ok ? k.tokenCount.toLocaleString("en-US") : "—"}</b><span>{tx("只美股和 ETF 已有代币", "US stocks and ETFs already tokenized")}</span></div>
        <div className="stat-card"><b className="num">{ok ? big(k.tokenCap, en) : "—"}</b><span>{tx("代币化美股总市值", "Tokenized stock market cap")}</span></div>
        <div className="stat-card"><b className="num">{ok ? big(k.tokenVol, en) : "—"}</b><span>{tx("一天的成交额", "Traded in one day")}</span></div>
      </div>
      <div className="ribbon">
        <span>{tx("美股代币的主战场在 Solana。在这里买，先比一比。", "Solana is where stock tokens trade. Compare before you buy.")}</span>
        <button className="primary" onClick={() => go("/trade")}>{tx("开始比价", "Start comparing")}</button>
      </div>
      <small className="source">{tx(`数据：CoinGecko，${d.getMonth() + 1} 月 ${d.getDate()} 日`, `Data: CoinGecko, ${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}`)}</small>
    </section>
  );
}

function Versions() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, CASE);
  const clock = useClock();
  const res = hourly(m, CASE, 10000);
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const rows = res.rows.filter((r) => r.reason !== "whitelist").sort((a, b) => a.price - b.price);
  const base = s.stock && s.stock.px > 0 ? s.stock.px : null;
  if (rows.length < 2 || m.settled === false) return null;
  const name = nameOf(s, en);
  const ys = rows.map((_, i) => (rows.length === 1 ? 150 : 40 + (220 * i) / (rows.length - 1)));
  return (
    <section className="versions">
      <div className="versions-copy">
        <h2>{tx("一只股票，好几个价格", "One stock, several prices")}</h2>
        <p>
          {tx(
            `同一只${name}，${rows.map((r) => r.issuer).join("、")} 各发一种代币。它们在不同的池子里交易，由不同的做市商报价，所以同一时刻会有好几个价格。`,
            `${name} comes as tokens from ${rows.map((r) => r.issuer).join(", ")}. They trade in different pools with different market makers, so one moment has several prices.`,
          )}
        </p>
        {base && (
          <div className="ref-line"><i />{tx(`${venueName(s.stock?.exchange, en)}正股价`, `${venueName(s.stock?.exchange, en)} price`)} <b className="num">{cash(base, 2)}</b></div>
        )}
        {look && look.fakes > 0 && (
          <p className="fine">
            {tx(
              `本站只收录发行方的官方合约。在 Jupiter 搜「${s.tic}」，前 ${look.shown} 个结果里另有 ${look.fakes} 个同名代币，与${name}无关。`,
              `We list only issuers' official contracts. Searching "${s.tic}" on Jupiter, ${look.fakes} of the top ${look.shown} results are unrelated namesakes.`,
            )}
          </p>
        )}
        <small className="source">{tx(`右侧为买 $1 万${name}时各家的每股成交价，${clock} 的报价`, `Per-token price when buying $10K of ${name}, quotes from ${clock}`)}</small>
      </div>
      <div className="versions-art">
        <div className="node"><b className="num">{s.tic}</b><span>{name}</span></div>
        <svg viewBox="0 0 160 300" aria-hidden="true">
          {rows.map((r, i) => (
            <path key={r.issuer} d={`M0 150 C 80 150 80 ${ys[i]} 160 ${ys[i]}`} stroke={colors[r.issuer]} strokeWidth="2" fill="none" />
          ))}
        </svg>
        <div className="version-list">
          {rows.map((r) => {
            const dev = base ? (r.price / base - 1) * 100 : null;
            const sym = s.versions.find((v) => v.iss === r.issuer)?.sym ?? "";
            return (
              <div className="version" key={r.issuer} style={{ borderLeftColor: colors[r.issuer] }}>
                <IssuerMark issuer={r.issuer} size={32} />
                <span className="who"><b>{r.issuer}</b><small className="num">{sym}</small></span>
                <span className="px">
                  <b className="num">{cash(r.price, 3)}</b>
                  {dev != null && <small className={"num " + (dev <= 0 ? "cheap" : "dear")}>{dev >= 0 ? tx(`比正股高 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above the stock`) : tx(`比正股低 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below the stock`)}</small>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Checks() {
  const tx = useTx();
  const items: { g: React.ReactNode; t: [string, string]; d: [string, string] }[] = [
    { g: <span className="g-real"><i /><i className="on" /><i /><i /></span>, t: ["认准正版", "Only the real ones"], d: ["只比发行方的官方合约，冒名代币一概不收。", "Only issuers' official contracts. Lookalikes never make the list."] },
    { g: <span className="g-bars"><i style={{ background: colors.Backpack, width: "92%" }} /><i style={{ background: colors.xStocks, width: "70%" }} /><i style={{ background: colors.Ondo, width: "62%" }} /></span>, t: ["去哪家买", "Where to buy"], d: ["同时问遍每一家，挑到手最多的那家。", "Ask every issuer at once and pick the one that gives the most."] },
    { g: <span className="g-scale"><i /><b /><em /></span>, t: ["现在贵不贵", "Is it pricey now"], d: ["对照正股的实时价格，偏贵时提醒你。", "Checked against the live stock price; flagged when it runs high."] },
    { g: <svg viewBox="0 0 120 40" className="g-trip"><path d="M10 30 C 40 2, 80 2, 110 30" /><path d="M110 30 C 80 44, 40 44, 10 30" strokeDasharray="3 4" /></svg>, t: ["卖不卖得掉", "Can you get out"], d: ["先试算买完马上卖回能拿回多少，卖不回来的不推荐。", "We price the sell-back first. If you can't get out, we don't recommend it."] },
  ];
  return (
    <section className="home-section">
      <h2>{tx("比价时，我们替你看四件事", "Four things we check for you")}</h2>
      <p className="lede">{tx("几家发行方，上千个美股代币，多数人只认识其中一家。", "Several issuers, a thousand stock tokens. Most people know one.")}</p>
      <div className="four-grid">
        {items.map((x) => (
          <article className="card thing" key={x.t[0]}>
            <div className="glyph" aria-hidden="true">{x.g}</div>
            <h3>{tx(...x.t)}</h3>
            <p>{tx(...x.d)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Board() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const clock = useClock();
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
        <small className="source">{tx(`${clock} 的报价，不含仅限白名单的 Securitize`, `Quotes from ${clock}, excluding whitelist-only Securitize`)}</small>
      </div>
      <div className="card board-card table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tx("股票", "Stock")}</th>
              <th>{tx("最划算", "Best")}</th>
              <th>{tx("最不划算", "Worst")}</th>
              <th>{tx("选错少拿（每 $1 万）", "Wrong pick costs (per $10K)")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.s.tic}>
                <th scope="row"><b className="num">{r.s.tic}</b><small>{en ? r.s.en : r.s.cn}</small></th>
                <td><i className="dot" style={{ background: colors[r.best] }} />{r.best}</td>
                <td><i className="dot" style={{ background: colors[r.worst] }} />{r.worst}</td>
                <td><span className="cost"><b className="num">{usd(r.cost)}</b><span className="track"><i style={{ width: `${Math.max(3, (r.cost / max) * 100)}%` }} /></span></span></td>
                <td className="go"><a className="text-link" href={`#/trade?symbol=${r.s.tic}&amount=10000`} onClick={(e) => (e.preventDefault(), go("/trade", { symbol: r.s.tic, amount: 10000 }))}>{tx("去比价", "Compare")}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a className="text-link" href="#/market?view=compare" onClick={(e) => (e.preventDefault(), go("/market", { view: "compare", amount: 10000 }))}>{tx(`看全部 ${m.stocks.length} 只`, `See all ${m.stocks.length}`)}</a>
    </section>
  );
}
