import React, { lazy, Suspense, useContext, useState } from "react";
import { ArrowUpRight, ArrowRight, Radio, Search, ShieldCheck } from "lucide-react";
import { colors, type Ranked } from "../../../packages/quotes/src/index";
import { Lang, sp, useTx, cash, tokens, ago, useNow, go, IssuerName } from "./core";
import { useMarket, findStock } from "./marketData";
import { useQuotes, type QuoteRun } from "./live";

const Prism = lazy(() => import("./Prism"));
const HERO_STOCKS = ["NVDA", "AAPL", "TSLA", "SPY"];
const HERO_AMOUNTS = [1000, 10000, 50000];

export function verdictText(run: QuoteRun, tx: (z: string, e: string) => string) {
  const r = run.ranked;
  if (!r.best) return tx("这一单没有能推荐的发行方", "No issuer can be recommended for this order");
  if (!r.second) return tx(`只有 ${r.best.issuer} 能买，没有可比的报价`, `Only ${r.best.issuer} can fill this, nothing to compare`);
  if (r.close) {
    const x = cash(Math.max(1, Math.ceil(r.spreadUsd ?? 0)));
    return tx(`各家差不到 ${x}，选哪家都行`, `Less than ${x} apart. Any of them is fine.`);
  }
  return tx(`去 ${r.best.issuer}，比第二名多拿 ${cash(r.gapUsd ?? 0)}`, `Go with ${r.best.issuer}: ${cash(r.gapUsd ?? 0)} more than the runner-up`);
}

/** One line that says where the numbers came from and how old they are. */
export function SourceLine({ run }: { run: QuoteRun | null }) {
  const tx = useTx(), en = useContext(Lang), now = useNow();
  const m = useMarket();
  if (!run) return null;
  if (run.source === "live")
    return <small className="source">{tx(`Jupiter 实时报价 · ${ago(run.at, en, now)}`, `Live Jupiter quotes · ${ago(run.at, en, now)}`)}</small>;
  return (
    <small className="source warn">
      {tx(
        `暂时连不上 Jupiter，下面是 ${sp(ago(m.quotesAsOf, en, now))}的整点报价估算，不能下单`,
        `Jupiter is unreachable. Showing estimates from the ${ago(m.quotesAsOf, en, now)} refresh; ordering is off`,
      )}
    </small>
  );
}

export function QuoteLog({ run, symbol, amount }: { run: QuoteRun | null; symbol: string; amount: number }) {
  const tx = useTx();
  if (!run) return null;
  const n = run.issuers.length,
    back = run.issuers.filter((s) => s.state !== "waiting").length;
  const ranked = (iss: string) => run.ranked.rows.find((r) => r.issuer === iss);
  return (
    <div className="quote-log glass" aria-live="polite">
      <div className="quote-heading">
        <span>
          {run.status === "loading"
            ? tx(`正在向 ${n} 家发行方询价`, `Asking ${n} issuers for quotes`)
            : tx(`买 ${cash(amount)} ${symbol}，问了 ${n} 家`, `Buying ${cash(amount)} of ${symbol}, asked ${n} issuers`)}
        </span>
        <span className="num">{run.status === "loading" ? `${back} / ${n}` : ""}</span>
      </div>
      {(run.status === "loading" || run.source === "live" ? run.issuers : run.ranked.rows.map((r) => ({ issuer: r.issuer, state: "est" as const }))).map((s) => {
        const r = ranked(s.issuer);
        return (
          <div className={"quote-row " + (s.state === "waiting" ? "waiting" : "")} key={s.issuer}>
            <IssuerName issuer={s.issuer} muted={r?.reason === "whitelist"} />
            <span className="num">
              {s.state === "waiting"
                ? tx("询价中", "Quoting")
                : s.state === "failed"
                  ? tx("没有返回", "No answer")
                  : r?.reason === "whitelist"
                    ? tx("需白名单", "Whitelist only")
                    : r
                      ? `${tokens(r.shares)} ${tx("枚", "tokens")}`
                      : "—"}
            </span>
          </div>
        );
      })}
      <div className={"verdict " + (run.status !== "loading" ? "visible" : "")}>
        {run.status === "done" ? verdictText(run, tx) : run.status === "failed" ? tx("这次一家都没有返回报价", "No issuer answered this time") : " "}
      </div>
    </div>
  );
}

export default function Home() {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow();
  const [symbol, setSymbol] = useState("NVDA"),
    [amount, setAmount] = useState(10000),
    [nonce, setNonce] = useState(0);
  const run = useQuotes(m, symbol, amount, nonce);
  const rows: Ranked[] = run ? run.ranked.rows : [];
  const nvda = findStock(m, "NVDA");
  const nvdaRows = nvda.versions
    .filter((v) => v.buy[1] && v.iss !== "Securitize")
    .map((v) => ({ iss: v.iss, px: v.buy[1]! }))
    .sort((a, b) => a.px - b.px);
  const gaps = m.stocks.filter((s) => s.gap10k).sort((a, b) => b.gap10k!.usd - a.gap10k!.usd).slice(0, 5);
  const maxGap = gaps[0]?.gap10k?.usd || 1;
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <h1>
            {tx("链上美股，", "Onchain stocks.")}
            <br />
            {tx("比比看再交易。", "Compare, then trade.")}
          </h1>
          <p className="intro">
            {tx(
              "同一只美股，在 Solana 上有好几家发行的代币，价格各不一样。我们同时问遍每一家，告诉你哪家到手最多。",
              "On Solana, the same US stock comes as tokens from several issuers, each with its own price. We ask every one of them at once and show where you get the most.",
            )}
          </p>
          <div className="chips-stack">
            <div className="chips">
              {HERO_STOCKS.map((s) => (
                <button aria-pressed={s === symbol} key={s} onClick={() => setSymbol(s)}>
                  {s}
                </button>
              ))}
            </div>
            <div className="chips">
              {HERO_AMOUNTS.map((n) => (
                <button aria-pressed={n === amount} key={n} onClick={() => setAmount(n)}>
                  {cash(n)}
                </button>
              ))}
            </div>
          </div>
          <QuoteLog run={run} symbol={symbol} amount={amount} />
          <div className="actions">
            <button className="primary" onClick={() => go("/trade", { symbol, amount })}>
              {tx("去比价下单", "Compare and order")}
              <ArrowUpRight size={18} />
            </button>
            <button onClick={() => setNonce((n) => n + 1)} disabled={run?.status === "loading"}>
              {tx("重新询价", "Ask again")}
            </button>
          </div>
          <SourceLine run={run} />
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism rows={rows} completed={run?.status === "done"} english={en} cycle={(run?.id.length ?? 0) + amount + symbol.charCodeAt(0) + nonce} />
          </Suspense>
        </div>
      </section>

      <section className="home-section split">
        <div>
          <h2>
            {tx("一只股票，", "One stock,")}
            <br />
            {tx("好几个价格", "several prices")}
          </h2>
          <p>
            {tx(
              "同一只英伟达，xStocks、Ondo、Backpack 各发一种代币。它们在不同的池子里交易，由不同的做市商报价，所以同一时刻会有好几个价格。",
              "xStocks, Ondo and Backpack each issue their own NVIDIA token. They trade in different pools with different market makers, so at any moment there are several prices.",
            )}
          </p>
          {nvda.ref && (
            <p>
              {tx("参考价", "Reference price")} <b className="num">{cash(nvda.ref, 2)}</b>
            </p>
          )}
          <small className="source">
            {tx(`买 $1 万时每枚的价格 · 整点报价，${ago(m.quotesAsOf, en, now)}`, `Price per token when buying $10K · hourly quotes, ${ago(m.quotesAsOf, en, now)}`)}
          </small>
        </div>
        <div className="price-map">
          <div className="stock-node">
            NVDA<small>{tx("英伟达", "NVIDIA")}</small>
          </div>
          <div className="map-links">
            <svg viewBox="0 0 140 270" preserveAspectRatio="none">
              {nvdaRows.slice(0, 3).map((r, i) => (
                <path key={r.iss} d={["M0 135 C70 135 55 40 140 40", "M0 135 H140", "M0 135 C70 135 55 230 140 230"][i]} stroke={colors[r.iss]} />
              ))}
            </svg>
          </div>
          <div className="map-prices">
            {nvdaRows.slice(0, 3).map((r) => (
              <div className="card" style={{ borderLeftColor: colors[r.iss] }} key={r.iss}>
                <IssuerName issuer={r.iss} />
                <b className="num">{cash(r.px, 2)}</b>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section">
        <h2>{tx("比价时，我们替你看三件事", "Three things we check for you")}</h2>
        <p>{tx("四家发行方，几十个美股代币，多数人只认识其中一家。", "Four issuers, dozens of stock tokens. Most people only know one of them.")}</p>
        <div className="three-grid features">
          {[
            [tx("去哪家买", "Where to buy"), tx("同时问遍每一家，挑到手最多的那家。", "We ask every issuer at once and pick the one that gets you the most.")],
            [tx("买多少", "How much"), tx("金额一变，最优的那家也会变。大单小单，各有各的去处。", "The best issuer changes with size. Small and large orders often belong in different places.")],
            [tx("现在贵不贵", "Is it expensive right now"), tx("对照参考价，偏贵时提醒你；卖不回来的，不推荐。", "We compare with the reference price, warn you when it runs rich, and never recommend a token you can't sell back.")],
          ].map(([title, body], i) => (
            <div className="card" key={i}>
              <MiniChart kind={i} />
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="section-heading">
          <h2>{tx("差价榜", "Biggest gaps")}</h2>
          <small className="source">{tx(`每买 $1 万，选错发行方多花多少 · 整点报价，${ago(m.quotesAsOf, en, now)}`, `Cost of picking the wrong issuer per $10K · hourly quotes, ${ago(m.quotesAsOf, en, now)}`)}</small>
        </div>
        <div className="card table-wrap">
          <table className="gap-table">
            <thead>
              <tr>
                <th>{tx("股票", "Stock")}</th>
                <th>{tx("到手最多", "Most tokens")}</th>
                <th>{tx("到手最少", "Fewest tokens")}</th>
                <th>{tx("选错多花", "Cost of picking wrong")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {gaps.map((s) => (
                <tr key={s.tic}>
                  <td>
                    <b>{s.tic}</b>
                    <small>{en ? s.en : s.cn}</small>
                  </td>
                  <td>
                    <IssuerName issuer={s.gap10k!.best} />
                  </td>
                  <td>
                    <IssuerName issuer={s.gap10k!.worst} />
                  </td>
                  <td>
                    <div className="cost-bar">
                      <b className="num">{cash(s.gap10k!.usd)}</b>
                      <span style={{ width: Math.max(2, (s.gap10k!.usd / maxGap) * 130) }} />
                    </div>
                  </td>
                  <td>
                    <button className="text-link" onClick={() => go("/trade", { symbol: s.tic, amount: 10000 })}>
                      {tx("去比价", "Compare")}
                      <ArrowUpRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="source">{tx("只比较普通钱包能买、也能卖回来的发行方。", "Only issuers an ordinary wallet can buy and sell back are compared.")}</p>
        <button className="text-link" onClick={() => go("/market")}>
          {tx(`看全部 ${m.stocks.length} 只`, `See all ${m.stocks.length}`)}
          <ArrowRight size={16} />
        </button>
      </section>

      <section className="safety">
        {[
          [Radio, tx("报价实时来自 Jupiter", "Quotes come live from Jupiter")],
          [Search, tx("每个代币地址都能在 Solscan 核对", "Every token address can be checked on Solscan")],
          [ShieldCheck, tx("现在是模拟交易，不碰你的钱包和资金", "Trading is simulated. Your wallet and funds are never touched")],
        ].map(([Icon, label], i) => {
          const I = Icon as typeof Radio;
          return (
            <div key={i}>
              <I size={22} />
              <span>{label as string}</span>
            </div>
          );
        })}
      </section>

      <section className="card agent-banner split">
        <div>
          <h2>{tx("下一位买家，可能是 AI", "The next buyer may be an AI")}</h2>
          <p>
            {tx(
              "同一套比价做成按次付费的接口。AI Agent 付 0.01 USDC，就能拿到哪家最划算。接口还在设计阶段，页面上可以试用演示。",
              "The same comparison as a pay-per-call API. An agent pays 0.01 USDC and gets the best issuer. The API is still being designed; you can try a demo on the page.",
            )}
          </p>
          <button className="primary" onClick={() => go("/agent")}>
            {tx("看接口设计", "See the API design")}
          </button>
        </div>
        <pre>{`GET /v1/quote?symbol=NVDA&amount=10000\n← 402  ${tx("请付 0.01 USDC", "pay 0.01 USDC")}\n→ ${tx("付款后重发（演示中为模拟）", "retry with payment (simulated in the demo)")}\n← 200 ${tx("比价结果", "comparison result")}`}</pre>
      </section>
    </main>
  );
}

export function MiniChart({ kind }: { kind: number }) {
  return (
    <svg className="mini-chart" viewBox="0 0 300 100" aria-hidden="true">
      {kind === 0 ? (
        <>
          {[240, 180, 120].map((w, i) => (
            <rect key={w} x="0" y={12 + i * 28} width={w} height="16" rx="3" fill={[colors.Backpack, colors.xStocks, colors.Ondo][i]} />
          ))}
        </>
      ) : kind === 1 ? (
        <>
          <path d="M0 85 Q160 80 280 5" stroke={colors.Backpack} />
          <path d="M0 45 L280 50" stroke={colors.Ondo} />
          <circle cx="184" cy="47" r="9" stroke="var(--text)" />
        </>
      ) : (
        <>
          <rect x="0" y="45" width="280" height="12" rx="6" fill="var(--bg)" />
          <rect x="90" y="45" width="95" height="12" fill="var(--line)" />
          <path d="M140 25V80" stroke="var(--muted)" />
          <circle cx="115" cy="51" r="10" fill="var(--text)" />
        </>
      )}
    </svg>
  );
}
