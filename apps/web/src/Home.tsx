import React, { lazy, Suspense, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, ShieldCheck, Wallet } from "lucide-react";
import { rankQuotes, RESTRICTED } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, big, tokens, useNow, go, IssuerMark, StockMark } from "./core";
import { useMarket, findStock, bucketQuotes, quoteTime, type MarketData } from "./marketData";
import { SourceLine } from "./verdicts";
import { useQuotes, MIN_AMOUNT, MAX_AMOUNT } from "./live";
import { Checklist, useReveal } from "./checks";
import { useLookalikes } from "./lookalikes";

const Prism = lazy(() => import("./Prism"));
/** Stocks in the hero example. Each one is shown only when the hourly data has it. */
const HERO_STOCKS = ["AAPL", "GOOGL", "AMZN", "NVDA"];
const AMOUNTS = [1000, 10000, 50000];
const PRESETS = [100, 1000, 10000, 50000];
function parseAmount(t: string) {
  const n = Number(t.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= MIN_AMOUNT && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : null;
}
/** The stock the agent sample uses. */
const CASE = "AAPL";
const short = (n: number) => (n >= 1000 ? `$${n / 1000}K` : `$${n}`);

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
  const [text, setText] = useState("1000");
  const typed = parseAmount(text);
  const [amount, setAmount] = useState<number | null>(1000);
  useEffect(() => {
    const id = setTimeout(() => setAmount(typed), 450);
    return () => clearTimeout(id);
  }, [text]);
  const s = findStock(m, symbol);
  const run = useQuotes(m, symbol, amount, 0);
  const res = run && run.status !== "loading" ? run.ranked : null;
  const shown = useReveal(run?.id, !!run && run.status !== "loading");
  const name = en ? s.en : !/^[A-Za-z]/.test(s.cn) ? s.cn : " " + s.cn;
  return (
    <main className="home">
      <section className="home-hero">
        <div className="home-hero-copy">
          <h1>
            {tx("链上买美股，", "Buying US stocks onchain?")}
            <br />
            {tx("先问哪里值得买。", "Ask Worthwhere first.")}
          </h1>
          <p className="intro">
            {tx(
              "苹果、英伟达、标普 500，现在用 USDC 就能在链上买到，几十美元也能买，美股休市也照样成交。麻烦的是，同一只股票有好几家机构在发，还混着不少借名字的冒牌币。下单之前，我们帮你认准正版、挑出最值的那家。",
              "Apple, Nvidia, the S&P 500: you can now buy them onchain with USDC, in small amounts, even when Wall Street is closed. The catch is that several firms issue the same stock, and lookalike coins borrow the name. Before you buy, we find the real ones and the best deal.",
            )}
          </p>
          <div className="checker card">
            <div className="checker-ask">
              <div className="seg" role="radiogroup" aria-label={tx("股票", "Stock")}>
                {stocks.map((t) => (
                  <button key={t} role="radio" aria-checked={t === symbol} onClick={() => setSymbol(t)}>
                    <StockMark tic={t} size={20} />
                    <span className="num">{t}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="checker-amount">
              <label className={"amount-field" + (typed === null ? " invalid" : "")}>
                <span className="sr-only">{tx("金额（USDC）", "Amount (USDC)")}</span>
                <span aria-hidden="true">$</span>
                <input inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={typed === null} />
              </label>
            <div className="chips quiet" aria-label={tx("常用金额", "Common amounts")}>
              {PRESETS.map((n) => (
                <button key={n} aria-pressed={typed === n} onClick={() => setText(String(n))}>{short(n)}</button>
              ))}
            </div>
            </div>
            <p className="checker-head">
              {typed === null
                ? tx(`填 ${cash(MIN_AMOUNT)} 到 ${cash(MAX_AMOUNT)} 之间的金额`, `Enter ${cash(MIN_AMOUNT)} to ${cash(MAX_AMOUNT)}`)
                : tx(`用 ${cash(typed)} 买${name}，先看这四件事`, `Before you put ${cash(typed)} into ${name}, check four things`)}
            </p>
            {typed !== null && <Checklist symbol={symbol} res={res} shown={shown} />}
            <div className="checker-foot">
              <button className="primary" disabled={typed === null} onClick={() => go("/trade", { symbol, amount: typed ?? undefined })}>
                {tx("按这个方案模拟买入", "Try this as a simulated buy")}
              </button>
              <SourceLine run={run} />
            </div>
          </div>
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism rows={(res?.rows ?? []).filter((r) => r.reason !== "whitelist")} completed={!!res} english={en} cycle={(amount ?? 0) + symbol.charCodeAt(0)} />
          </Suspense>
        </div>
      </section>

      <Onchain />
      <Lookalikes symbol={symbol} />
      <Issuers />
      <Size symbol={symbol} />

      <section className="home-trust">
        <p><Wallet size={20} aria-hidden="true" />{tx("不连你的钱包，不碰你的钱", "We never touch your wallet or money")}</p>
        <p><ArrowLeftRight size={20} aria-hidden="true" />{tx("报价都来自 Jupiter，现问现报", "Every quote comes from Jupiter, asked live")}</p>
        <p><ShieldCheck size={20} aria-hidden="true" />{tx("现在是模拟交易，下单不花真钱", "Trading is simulated for now: no real money")}</p>
      </section>

      <section className="card agent-banner split">
        <div>
          <h2>{tx("下一位买家，可能是 AI", "The next buyer may be an AI")}</h2>
          <p>{tx("这套核对也能给 AI Agent 用：问一句买什么、买多少，拿回该买哪个合约、去哪家买。", "AI agents can run the same checks: ask what and how much, get back which contract to buy and where.")}</p>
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

function Lookalikes({ symbol }: { symbol: string }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, symbol);
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const name = en ? s.en : s.cn;
  const open = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const fakes = look?.items.filter((x) => !x.official) ?? [];
  const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;
  return (
    <section className="home-section look">
      <div className="look-copy">
        <h2>{tx("同一个代码，真的假的混在一起", "Same ticker, real and fake mixed together")}</h2>
        <p>
          {tx(
            `链上发币没有门槛，谁都能把自己的币叫作 ${s.tic}。${name}真正由机构发行、背后有股票托管的，只有这 ${open.length} 个；其余同名的跟${name}毫无关系，有的还自称“官方”。`,
            `Anyone can issue a coin and call it ${s.tic}. Only these ${open.length} are issued by firms that hold the real ${name} stock; the other namesakes have nothing to do with it, and some call themselves "official".`,
          )}
        </p>
        <p className="look-tip">
          {tx("认币要认合约地址，它相当于代币的身份证号。名字和图标都能仿，地址仿不了。", "Check the contract address, a token's ID number. Names and logos can be copied; the address can't.")}
        </p>
      </div>
      <div className="look-board">
        <ul className="look-real">
          {open.map((v) => (
            <li key={v.mint}>
              <IssuerMark issuer={v.iss} size={30} />
              <span><b className="num">{v.sym}</b><small>{v.iss}</small></span>
              <a className="num" href={"https://solscan.io/token/" + v.mint} target="_blank" rel="noreferrer">{short(v.mint)}</a>
            </li>
          ))}
        </ul>
        {look && fakes.length > 0 && (
          <>
            <p className="look-count">
              <b className="num">{fakes.length}</b>
              {tx(`个同样叫 ${s.tic} 的冒牌币`, ` lookalikes also called ${s.tic}`)}
            </p>
            <ul className="look-fakes" aria-label={tx("冒牌币的合约地址", "Lookalike contract addresses")}>
              {fakes.map((x) => <li key={x.id} className="num">{short(x.id)}</li>)}
            </ul>
            <small className="source">
              {tx(`在 Jupiter 搜「${s.tic}」的前 ${look.shown} 个结果，刚刚查的。`, `Top ${look.shown} results for "${s.tic}" in Jupiter's token search, checked just now.`)}
            </small>
          </>
        )}
      </div>
    </section>
  );
}

type IssuerFact = { iss: string; who: [string, string]; held: [string, string]; back: [string, string]; no: [string, string]; src: string };
/** From each issuer's or partner's public material, checked December 2026. */
const ISSUER_FACTS: IssuerFact[] = [
  {
    iss: "xStocks",
    who: ["Backed（瑞士代币化公司）", "Backed, a Swiss tokenization firm"],
    held: ["受监管的托管机构，1 枚对 1 股", "A regulated custodian, 1 token to 1 share"],
    back: ["可以找 Backed 赎回，另收费", "Redeemable with Backed, for a fee"],
    no: ["美国、英国、加拿大、澳大利亚等", "US, UK, Canada, Australia and others"],
    src: "https://www.kraken.com/legal/xstocks",
  },
  {
    iss: "Ondo",
    who: ["Ondo Global Markets", "Ondo Global Markets"],
    held: ["美国注册券商，1 枚对 1 股", "US-registered broker-dealers, 1 to 1"],
    back: ["合资格用户工作日可申购、赎回", "Eligible users can mint and redeem on weekdays"],
    no: ["美国、英国等", "US, UK and others"],
    src: "https://solana.com/news/ondo-global-markets-tokenized-stocks-etfs-solana",
  },
  {
    iss: "Backpack",
    who: ["Backpack Securities（Backpack 旗下券商）", "Backpack Securities, Backpack's broker-dealer"],
    held: ["Backpack Securities 名下，1 枚对 1 股", "Held through Backpack Securities, 1 to 1"],
    back: ["存回 Backpack 交易所，换成真股票", "Deposit to Backpack Exchange to convert into the share"],
    no: ["以 Backpack 说明为准", "See Backpack's terms"],
    src: "https://learn.backpack.exchange/blog/20-new-tokenized-stocks-solana",
  },
];

function Issuers() {
  const tx = useTx();
  return (
    <section className="home-section issuers">
      <h2>{tx("正规发行的几家，像几家不同的券商", "The real issuers are like different brokers")}</h2>
      <p>
        {tx(
          "它们都声明每枚代币背后托管着一股真股票。不一样的是：谁来发、股票放在哪、能不能换回真股票、哪些地方的人不能买。",
          "Each says every token is backed by a real share. What differs is who issues it, where the share is held, whether you can swap back into the share, and who can't buy.",
        )}
      </p>
      <div className="table-wrap">
        <table className="issuer-table">
          <thead>
            <tr>
              <th>{tx("发行方", "Issuer")}</th>
              <th>{tx("谁在发", "Who issues it")}</th>
              <th>{tx("股票放在哪", "Where the shares sit")}</th>
              <th>{tx("能换回真股票吗", "Swap back into shares?")}</th>
              <th>{tx("不对这些地区开放", "Not available in")}</th>
            </tr>
          </thead>
          <tbody>
            {ISSUER_FACTS.map((f) => (
              <tr key={f.iss}>
                <th scope="row"><span className="issuer-cell"><IssuerMark issuer={f.iss} size={26} />{f.iss}</span></th>
                <td>{tx(...f.who)}</td>
                <td>{tx(...f.held)}</td>
                <td>{tx(...f.back)}</td>
                <td>{tx(...f.no)}</td>
              </tr>
            ))}
            <tr className="off">
              <th scope="row"><span className="issuer-cell"><IssuerMark issuer="Securitize" size={26} />Securitize</span></th>
              <td colSpan={4}>{tx("要先开户、进白名单才能持有，散户在链上直接买不到，本站不比较。", "Needs an account and whitelist before you can hold it; not something you can just buy onchain, so we don't compare it.")}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <small className="source">
        {tx("代币是跟着股价走的凭证，一般没有投票权。以上摘自各家及合作方的公开资料，2026 年 12 月整理，以各家最新说明为准：", "A token tracks the share price and usually carries no vote. Compiled from public material in December 2026; each issuer's latest terms apply: ")}
        {ISSUER_FACTS.map((f, i) => (
          <React.Fragment key={f.iss}>
            <a className="text-link inline" href={f.src} target="_blank" rel="noreferrer">{f.iss}</a>
            {i < ISSUER_FACTS.length - 1 ? tx("、", ", ") : tx("。", ".")}
          </React.Fragment>
        ))}
      </small>
    </section>
  );
}

function Size({ symbol }: { symbol: string }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, symbol);
  const name = en ? s.en : s.cn;
  const costs = AMOUNTS.map((n) => hourly(m, symbol, n).costUsd);
  const maxCost = Math.max(1, ...costs.map((c) => c ?? 0));
  const time = useTimeLabel();
  const top = m.stocks
    .map((x) => ({ s: x, c: hourly(m, x.tic, 50000).costUsd ?? 0 }))
    .sort((a, b) => b.c - a.c)[0];
  return (
    <section className="home-section size split">
      <div>
        <h2>{tx("买得越多，越要挑", "The more you buy, the more it matters")}</h2>
        <p>
          {tx(
            "小额买入，各家只差几毛钱，认准正版就够了。金额一大，池子深浅就显出来了，选错一家，差的是几百上千美元。",
            "On a small order the issuers are pennies apart; just get the real one. On a big order, thin pools show, and a wrong pick costs hundreds or thousands.",
          )}
        </p>
        {top && top.c >= 100 && (
          <p className="size-top">
            {tx(
              `这一轮差得最多的是${/^[A-Za-z]/.test(top.s.cn) ? " " + top.s.cn : top.s.cn}：买 $5 万，选错一家少拿 ${usd(top.c)}。`,
              `The widest gap this round is ${top.s.en}: on $50K, a wrong pick gets you ${usd(top.c)} less.`,
            )}
          </p>
        )}
      </div>
      <div className="card size-card">
        <p className="size-head">{tx(`${name}，选错一家少拿多少`, `${name}: what a wrong pick costs`)}</p>
        <ul className="size-bars">
          {AMOUNTS.map((n, i) => (
            <li key={n}>
              <span className="num">{short(n)}</span>
              <i style={{ width: `${Math.max(2, ((costs[i] ?? 0) / maxCost) * 100)}%` }} />
              <b className="num">{costs[i] == null ? "—" : usd(costs[i]!)}</b>
            </li>
          ))}
        </ul>
        <small className={"source" + (m.mode === "live" ? "" : " warn")}>{time}</small>
      </div>
    </section>
  );
}
