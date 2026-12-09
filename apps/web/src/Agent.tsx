import React, { useContext, useEffect, useRef, useState } from "react";
import { Lang, useTx, cash, tokens } from "./core";
import { useMarket } from "./marketData";
import { useQuotes } from "./live";

export default function Agent() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const [symbol, setSymbol] = useState("NVDA"),
    [amount, setAmount] = useState(10000),
    [step, setStep] = useState(0),
    [sent, setSent] = useState(0),
    [tab, setTab] = useState("curl");
  const run = useQuotes(m, symbol, sent ? amount : null, sent);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  function send() {
    timers.current.forEach(clearTimeout);
    setStep(1);
    setSent((n) => n + 1);
    [2, 3, 4].forEach((s, i) => timers.current.push(setTimeout(() => setStep(s), (i + 1) * 600)));
  }
  const best = run?.ranked.best;
  const result =
    run?.status === "done"
      ? [`← 200 OK`, `  best: ${best?.issuer ?? "none"} · ${best ? tokens(best.shares) : "—"} tokens`, `  source: ${run.source === "live" ? "jupiter (live)" : "hourly estimate"}`, `  tx: null  # ${tx("模拟模式不生成交易", "no transaction in simulation")}`]
      : run?.status === "failed"
        ? [`← 503  ${tx("一家报价都没拿到", "no quotes")}`]
        : [`  ${tx("正在向 Jupiter 询价…", "asking Jupiter…")}`];
  const logs = [
    `$ GET /v1/quote?symbol=${symbol}&amount=${amount}`,
    `← 402 Payment Required · 0.01 USDC · Solana`,
    `→ ${tx("模拟付款后重发（不签名、不扣款）", "retry after a simulated payment (no signature, no charge)")}`,
    ...result,
  ];
  const shown = step >= 4 ? logs : logs.slice(0, step);
  const code =
    tab === "curl"
      ? `# ${tx("第一次请求返回 402 和付款要求", "The first request returns 402 with payment requirements")}\ncurl -i "https://api.worthwhere.example/v1/quote?symbol=NVDA&amount=10000"\n\n# ${tx("付款后带上 X-PAYMENT 头重发", "Retry with the X-PAYMENT header after paying")}\ncurl -H "X-PAYMENT: <payment>" "https://api.worthwhere.example/v1/quote?symbol=NVDA&amount=10000"`
      : tab === "TypeScript"
        ? `import { wrapFetchWithPayment } from "x402-fetch";\n\n// ${tx("x402-fetch 会自动付款并重发", "x402-fetch pays and retries automatically")}\nconst pay = wrapFetchWithPayment(fetch, wallet);\nconst res = await pay("https://api.worthwhere.example/v1/quote?symbol=NVDA&amount=10000");\nconst { best, ranking, tx } = await res.json();`
        : JSON.stringify(
            {
              symbol: "NVDA",
              amount_usdc: 10000,
              best: { issuer: "Backpack", tokens: 65.912, price: 151.718 },
              ranking: [
                { issuer: "Backpack", tokens: 65.912, sell_back_loss_pct: 0.32 },
                { issuer: "Ondo", tokens: 65.796, sell_back_loss_pct: 0.38 },
              ],
              tx: "<base64 unsigned transaction, when a wallet is given>",
            },
            null,
            2,
          );
  return (
    <main className="agent-page">
      <section className="split agent-hero">
        <div>
          <h1>
            {tx("下一位买家，", "The next buyer")}
            <br />
            {tx("可能是 AI。", "may be an AI.")}
          </h1>
          <p>
            {tx(
              "你的 Agent 要帮用户买美股代币时，调一次接口，就知道哪家到手最多。按次付 0.01 USDC，不用注册，不用 API key。",
              "When your agent buys a stock token for a user, one call tells it which issuer gives the most. 0.01 USDC per call, no sign-up, no API key.",
            )}
          </p>
          <p className="source warn">{tx("接口还在设计阶段，没有上线。下面的试用里，比价是真实的，付款是模拟的。", "The API is still being designed and is not live. In the demo below, quotes are real and payment is simulated.")}</p>
          <div className="actions">
            <button className="primary" onClick={() => (document.getElementById("try")?.scrollIntoView({ behavior: "smooth" }), send())}>
              {tx("在线试一次", "Try it")}
            </button>
            <a href="#/agent" onClick={(e) => (e.preventDefault(), document.getElementById("api")?.scrollIntoView({ behavior: "smooth" }))} className="button">
              {tx("看接口设计", "See the API design")}
            </a>
          </div>
          <div className="agent-spec">
            <b>
              0.01 USDC<small>{tx("每次调用 · 暂定", "per call · tentative")}</small>
            </b>
            <b>
              x402<small>{tx("HTTP 原生付款", "Native HTTP payments")}</small>
            </b>
            <b>
              Solana<small>{tx("付款和成交", "Payment and execution")}</small>
            </b>
          </div>
        </div>
        <div className="terminal">
          <div>
            <span>● ● ●</span> {tx("演示：比价真实，付款模拟", "Demo: real quotes, simulated payment")}
          </div>
          <pre>{(shown.length ? shown : logs.slice(0, 3)).join("\n")}</pre>
        </div>
      </section>
      <section className="home-section">
        <h2>{tx("一次调用怎么走", "How one call works")}</h2>
        <div className="four-grid steps">
          {[
            [tx("发请求", "Send the request"), tx("告诉我们股票和金额", "Tell us the stock and amount")],
            [tx("收到付款要求", "Get a payment request"), tx("返回 402，写明要付 0.01 USDC", "A 402 response asks for 0.01 USDC")],
            [tx("付款重发", "Pay and retry"), tx("Agent 用自己的钱包在 Solana 上付款", "The agent pays on Solana from its own wallet")],
            [tx("拿到结果", "Get the result"), tx("最划算的发行方和各家排名", "Best issuer and the full ranking")],
          ].map(([a, b], i) => (
            <div className={"card " + (step === i + 1 ? "step-active" : "")} key={i}>
              <small>{tx(`第 ${i + 1} 步`, `Step ${i + 1}`)}</small>
              <h3>{a}</h3>
              <p>{b}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="try" className="card try">
        <h2>{tx("在线试一次", "Try it")}</h2>
        <div className="actions">
          <select aria-label={tx("股票", "Stock")} value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {m.stocks.map((s) => (
              <option key={s.tic} value={s.tic}>
                {s.tic}
              </option>
            ))}
          </select>
          <select aria-label={tx("金额", "Amount")} value={amount} onChange={(e) => setAmount(+e.target.value)}>
            {[1000, 10000, 50000].map((n) => (
              <option key={n} value={n}>
                {cash(n)}
              </option>
            ))}
          </select>
          <button className="primary" onClick={send} disabled={run?.status === "loading"}>
            {tx("发送请求（模拟付款）", "Send request (simulated payment)")}
          </button>
        </div>
        <pre aria-live="polite">{sent ? shown.join("\n") : tx("还没发送请求", "No request sent yet")}</pre>
      </section>
      <section id="api" className="home-section">
        <h2>{tx("接口设计", "API design")}</h2>
        <div className="two-grid">
          <div>
            <div className="card">
              {[
                ["quote", tx("比较各家发行方，返回最划算的一家和完整排名", "Compare issuers; returns the best one and the full ranking")],
                ["spreads", tx("差价榜，每小时更新", "Biggest gaps, refreshed hourly")],
                ["market", tx("全市场看板的全部数据", "All market dashboard data")],
              ].map(([e, d]) => (
                <div className="api-row" key={e}>
                  <code>GET /v1/{e}</code>
                  <span>{d}</span>
                  <span>0.01 USDC</span>
                </div>
              ))}
            </div>
            <p className="source">{tx("参数：symbol（股票代码）、amount（USDC 金额）、side（buy 或 sell）。以上为设计稿，域名为示例。", "Parameters: symbol, amount (USDC), side (buy or sell). This is a design; the domain is an example.")}</p>
          </div>
          <div className="card code-card">
            <div className="tabs" role="tablist">
              {["curl", "TypeScript", "JSON"].map((x) => (
                <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? "selected" : ""} onClick={() => setTab(x)}>
                  {x === "JSON" ? tx("返回示例", "Sample response") : x}
                </button>
              ))}
            </div>
            <pre>{code}</pre>
          </div>
        </div>
      </section>
      <span hidden>{en}</span>
    </main>
  );
}
