import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, RotateCw } from "lucide-react";
import { colors, LIMITS, unitScale, type Ranked } from "../../../packages/quotes/src/index";
import { Lang, sp, useTx, cash, tokens, pct, ago, stamp, useNow, go, setQuery, IssuerName, type Route } from "./core";
import { useMarket, findStock } from "./marketData";
import {
  useQuotes,
  retryIssuer,
  quoteSell,
  useHoldings,
  addHolding,
  reduceHolding,
  QUOTE_TTL,
  MIN_AMOUNT,
  MAX_AMOUNT,
  type QuoteRun,
  type Holding,
} from "./live";
import { verdictText, SourceLine } from "./Home";
import { VenueTable } from "./Market";

const jupiterLink = (mint: string) => `https://jup.ag/swap/USDC-${mint}`;
function parseAmount(s: string) {
  const n = Number(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= MIN_AMOUNT && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : null;
}

export default function Trade({ route }: { route: Route }) {
  const m = useMarket();
  const symbol = m.stocks.some((s) => s.tic === route.q.get("symbol")) ? route.q.get("symbol")! : "NVDA";
  const side = route.q.get("side") === "sell" ? "sell" : "buy";
  return (
    <main className="trade-layout">
      {side === "buy" ? <Buy key={symbol} symbol={symbol} route={route} /> : <Sell key={symbol} symbol={symbol} />}
    </main>
  );
}

function SideSwitch({ side, symbol }: { side: "buy" | "sell"; symbol: string }) {
  const tx = useTx();
  return (
    <div className="segmented" role="tablist">
      {(["buy", "sell"] as const).map((s) => (
        <button key={s} role="tab" aria-selected={s === side} className={s === side ? "selected" : ""} onClick={() => {
            setQuery({ side: s === "buy" ? undefined : "sell" });
            dispatchEvent(new Event("ww:route"));
          }}>
          {s === "buy" ? tx("买入", "Buy") : tx("卖出", "Sell")}
        </button>
      ))}
    </div>
  );
}
function StockSelect({ symbol }: { symbol: string }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  return (
    <label>
      {tx("股票", "Stock")}
      <select
        value={symbol}
        onChange={(e) => {
          setQuery({ symbol: e.target.value, issuer: undefined });
          dispatchEvent(new Event("ww:route"));
        }}
      >
        {m.stocks.map((s) => (
          <option key={s.tic} value={s.tic}>
            {s.tic} · {en ? s.en : s.cn}
          </option>
        ))}
      </select>
    </label>
  );
}
function ReferenceCard({ symbol }: { symbol: string }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow();
  const s = findStock(m, symbol);
  return (
    <div className="card reference-card">
      <small>{tx("参考价", "Reference price")}</small>
      <h3 className="num">{s.ref ? cash(s.ref, 2) : "—"}</h3>
      <p>
        {s.refSource === "perps"
          ? tx(`${s.refVenues.join("、")} 永续合约成交价，按成交量加权。`, `${s.refVenues.join(", ")} perpetuals, volume-weighted.`)
          : s.refSource === "coingecko"
            ? tx("CoinGecko 对这只股票所有代币的综合价。", "CoinGecko's composite price across this stock's tokens.")
            : tx("暂时没有参考价，所以不会给出推荐。", "No reference price right now, so nothing is recommended.")}
      </p>
      <small className="source">{tx(`CoinGecko · ${sp(ago(m.asOf, en, now))}更新`, `CoinGecko · updated ${ago(m.asOf, en, now)}`)}</small>
    </div>
  );
}

/* ================= BUY ================= */
function Buy({ symbol, route }: { symbol: string; route: Route }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow(1000);
  const initial = parseAmount(route.q.get("amount") || "") ?? 10000;
  const [text, setText] = useState(String(initial)),
    [amount, setAmount] = useState<number | null>(initial),
    [nonce, setNonce] = useState(0),
    [override, setOverride] = useState<QuoteRun | null>(null),
    [picked, setPicked] = useState<string | null>(route.q.get("issuer")),
    [receipt, setReceipt] = useState<null | { issuer: string; tokens: number; amount: number; symbol: string }>(null),
    [open, setOpen] = useState(false);
  const typed = parseAmount(text);
  useEffect(() => {
    const id = setTimeout(() => {
      setAmount(typed);
      if (typed) setQuery({ amount: typed });
    }, 500);
    return () => clearTimeout(id);
  }, [text]);
  const live = useQuotes(m, symbol, amount, nonce);
  const run = override && live && override.symbol === live.symbol && override.amount === live.amount && override.at >= live.at ? override : live;
  useEffect(() => setOverride(null), [symbol, amount, nonce]);
  const latestRunId = useRef<string | undefined>(undefined);
  latestRunId.current = run?.id;
  const ranked = run?.ranked;
  const eligible = ranked?.rows.filter((r) => r.eligible) ?? [];
  const chosen: Ranked | null = eligible.find((r) => r.issuer === picked) ?? ranked?.best ?? null;
  const selectedState = run?.issuers.find(s => s.issuer === chosen?.issuer);
  const selectedMultiplier = selectedState?.state === "ok" ? selectedState.quote.multiplier : null;
  let unitsValid = false;
  try { unitsValid = selectedMultiplier === unitScale(findStock(m, symbol).versions.find(v => v.mint === chosen?.mint)?.units!, now); } catch {}
  const stale = run ? now - run.at > QUOTE_TTL || (run.source === "live" && !unitsValid) : false;
  const changed = typed !== (run?.amount ?? null);
  const canOrder = !!(run && run.status === "done" && run.source === "live" && chosen && !stale && !changed && !receipt);
  const blocked = typed === null
    ? tx("先填一个有效金额", "Enter a valid amount first")
    : !run || run.status === "loading"
      ? tx("正在询价…", "Getting quotes…")
      : changed
        ? tx("金额改了，等新报价", "Amount changed, waiting for new quotes")
        : run.source !== "live"
          ? tx("现在拿不到实时报价，不能下单", "Live quotes are unavailable, so ordering is off")
          : !chosen
            ? tx("没有能推荐的发行方", "No issuer can be recommended")
            : stale
              ? tx("报价已过期，重新询价", "Quote expired, ask again")
              : "";
  function confirm() {
    if (!canOrder || !run || !chosen || Date.now() - run.at >= QUOTE_TTL) return;
    const v = findStock(m, symbol).versions.find((x) => x.iss === chosen.issuer)!;
    try { if (unitScale(v.units!) !== selectedMultiplier) return; } catch { return; }
    addHolding({ symbol, issuer: chosen.issuer, mint: chosen.mint, dec: v.dec, multiplier: selectedMultiplier!, tokens: chosen.shares, cost: run.amount });
    setReceipt({ issuer: chosen.issuer, tokens: chosen.shares, amount: run.amount, symbol });
  }
  const lossMax = Math.max(1, ...eligible.map((r) => r.lossUsd ?? 0));
  return (
    <>
      <aside>
        <div className="card order-card">
          <SideSwitch side="buy" symbol={symbol} />
          <StockSelect symbol={symbol} />
          <label htmlFor="amount">{tx("金额（USDC）", "Amount (USDC)")}</label>
          <div className={"amount-input" + (typed === null ? " invalid" : "")}>
            <span>$</span>
            <input
              id="amount"
              inputMode="decimal"
              autoComplete="off"
              value={text}
              aria-invalid={typed === null}
              aria-describedby="amount-help"
              onChange={(e) => {
                setText(e.target.value);
                setReceipt(null);
              }}
            />
          </div>
          <small id="amount-help" className={typed === null ? "error" : "hint"}>
            {typed === null ? tx(`请输入 ${cash(MIN_AMOUNT)} 到 ${cash(MAX_AMOUNT)} 之间的金额`, `Enter an amount between ${cash(MIN_AMOUNT)} and ${cash(MAX_AMOUNT)}`) : " "}
          </small>
          <div className="chips">
            {[1000, 10000, 50000].map((n) => (
              <button key={n} aria-pressed={typed === n} onClick={() => (setText(String(n)), setReceipt(null))}>
                {n >= 1000 ? `$${n / 1000}K` : cash(n)}
              </button>
            ))}
          </div>
          <button className="full" disabled={!amount || run?.status === "loading"} onClick={() => (setNonce((n) => n + 1), setReceipt(null))}>
            <RotateCw size={16} />
            {tx("重新询价", "Ask again")}
          </button>
          <SourceLine run={run} />
        </div>
        <ReferenceCard symbol={symbol} />
      </aside>

      <div className="trade-content">
        <section className="card compare" aria-live="polite">
          <div className="section-heading">
            <div>
              <small className="source">
                {run ? tx(`买 ${cash(run.amount)} ${symbol}，问了 ${run.issuers.length} 家`, `Buying ${cash(run.amount)} of ${symbol}, asked ${run.issuers.length} issuers`) : " "}
              </small>
              <h2>{typed === null ? tx("先填一个有效金额，再比价", "Enter a valid amount to compare") : run?.status === "done" ? verdictText(run, tx) : run?.status === "failed" ? tx("这次一家都没有返回报价", "No issuer answered this time") : tx("正在询价…", "Getting quotes…")}</h2>
            </div>
          </div>
          {typed === null ? null : run?.status === "failed" ? (
            <div className="empty">
              <p>{tx("可能是网络或 Jupiter 一时太忙。你的金额和股票都还在，可以直接再问一次。", "The network or Jupiter may be busy. Your stock and amount are kept; you can ask again.")}</p>
              <button className="primary" onClick={() => setNonce((n) => n + 1)}>
                {tx("重新询价", "Ask again")}
              </button>
            </div>
          ) : (
            <div className="pick-list" role="radiogroup" aria-label={tx("选择发行方", "Choose an issuer")}>
              <div className="pick-row head">
                <span />
                <span>{tx("发行方", "Issuer")}</span>
                <span className="n">{tx("到手", "You get")}</span>
                <span className="n">{tx("比最多的少拿", "Less than the most")}</span>
                <span className="n">{tx("每枚价格", "Price per token")}</span>
              </div>
              {(run?.issuers ?? []).map((st) => {
                const r = ranked?.rows.find((x) => x.issuer === st.issuer);
                const selectable = !!r?.eligible && run?.source === "live";
                const isChosen = chosen?.issuer === st.issuer;
                return (
                  <label key={st.issuer} className={"pick-row" + (isChosen ? " chosen" : "") + (!selectable ? " off" : "")}>
                    <input type="radio" name="issuer" checked={isChosen} disabled={!selectable} onChange={() => (setPicked(st.issuer), setQuery({ issuer: st.issuer }), setReceipt(null))} />
                    <span>
                      <IssuerName issuer={st.issuer} muted={!selectable} />
                      <small>
                        {run?.source !== "live" && r
                          ? r.reason === "whitelist"
                            ? tx("需白名单，普通钱包买不了", "Whitelist only, not for ordinary wallets")
                            : r.reason
                              ? tx("整点估算 · 不推荐", "Hourly estimate · not recommended")
                              : tx("整点估算", "Hourly estimate")
                          : st.state === "waiting"
                          ? tx("询价中", "Quoting")
                          : st.state === "failed"
                            ? st.why === "no-route"
                              ? tx("这个金额没有报价", "No quote at this amount")
                              : tx("5 秒内没有返回，已跳过", "No answer in 5 seconds, skipped")
                            : r?.reason === "whitelist"
                              ? tx("需白名单，普通钱包买不了", "Whitelist only, not for ordinary wallets")
                              : r?.reason === "exit-loss"
                                ? tx(`马上卖回要少 ${r.roundTripPct!.toFixed(2)}%，不推荐`, `Selling back loses ${r.roundTripPct!.toFixed(2)}%, not recommended`)
                                : r?.reason === "no-exit"
                                  ? tx("拿不到卖回报价，不推荐", "No sell-back quote, not recommended")
                                  : r?.reason === "deviation"
                                    ? tx(`比参考价${r.deviation! > 0 ? "贵" : "便宜"} ${Math.abs(r.deviation!).toFixed(1)}%，不推荐`, `${Math.abs(r.deviation!).toFixed(1)}% off the reference, not recommended`)
                                    : r?.reason === "no-reference"
                                      ? tx("暂时没有参考价", "No reference price")
                                      : r === ranked?.best
                                        ? tx("推荐", "Recommended")
                                        : tx("可以买", "Available")}
                      </small>
                      {st.state === "failed" && run && run.source === "live" && (
                        <button className="text-link small" onClick={async (e) => {
                          e.preventDefault();
                          const requestId = run.id;
                          const next = await retryIssuer(m, run, st.issuer);
                          if (latestRunId.current === requestId) setOverride(next);
                        }}>
                          {tx("单独重试", "Retry this one")}
                        </button>
                      )}
                    </span>
                    <b className="n num">{r && r.reason !== "whitelist" ? `${tokens(r.shares)} ${tx("枚", "")}` : "—"}</b>
                    <span className="n">
                      {r?.eligible ? (
                        r === ranked?.best ? (
                          <span className="tag">{tx("最多", "Most")}</span>
                        ) : (
                          <span className="loss">
                            <i style={{ width: `${Math.min(100, ((r.lossUsd ?? 0) / lossMax) * 100)}%`, background: colors[r.issuer] }} />
                            <b className="num">{cash(r.lossUsd ?? 0)}</b>
                          </span>
                        )
                      ) : (
                        <span className="muted">{tx("不参与比较", "Not compared")}</span>
                      )}
                    </span>
                    <span className="n num">{r ? cash(r.price, 2) : "—"}</span>
                  </label>
                );
              })}
            </div>
          )}
        </section>

        <section className={"card order" + (receipt ? " receipt" : "")}>
          {receipt ? (
            <>
              <Check size={28} />
              <h2>
                {tx(`已模拟买入 ${tokens(receipt.tokens)} 枚 ${receipt.symbol}（${receipt.issuer}）`, `Simulated buy: ${tokens(receipt.tokens)} ${receipt.symbol} tokens from ${receipt.issuer}`)}
              </h2>
              <p>{tx(`花了 ${cash(receipt.amount)}，已记入模拟持仓。没有动用任何资金，也没有链上交易。`, `Cost ${cash(receipt.amount)}, added to your simulated holdings. No funds moved and nothing was sent onchain.`)}</p>
              <div className="actions">
                <button onClick={() => (setReceipt(null), setNonce((n) => n + 1))}>{tx("再比一笔", "Compare another")}</button>
                <button onClick={() => (setQuery({ side: "sell" }), dispatchEvent(new Event("ww:route")))}>{tx("去卖出", "Go to sell")}</button>
              </div>
            </>
          ) : (
            <>
              <h3>{tx("确认这一单", "Confirm this order")}</h3>
              <dl className="summary">
                <dt>{tx("方向", "Side")}</dt>
                <dd>{tx("买入", "Buy")}</dd>
                <dt>{tx("股票", "Stock")}</dt>
                <dd>{symbol}</dd>
                <dt>{tx("金额", "Amount")}</dt>
                <dd className="num">{typed ? cash(typed, typed % 1 ? 2 : 0) : "—"}</dd>
                <dt>{tx("发行方", "Issuer")}</dt>
                <dd>{chosen ? <IssuerName issuer={chosen.issuer} /> : "—"}</dd>
                <dt>{tx("预计到手", "You get about")}</dt>
                <dd className="num">{chosen ? `${tokens(chosen.shares)} ${tx("枚", "tokens")}` : "—"}</dd>
                <dt>{tx("和参考价比", "Vs. reference")}</dt>
                <dd className="num">{chosen?.deviation != null ? `${chosen.deviation < 0 ? tx("便宜", "cheaper by ") : tx("贵", "pricier by ")} ${Math.abs(chosen.deviation).toFixed(2)}%` : "—"}</dd>
                <dt>{tx("马上卖回会少", "Selling straight back loses")}</dt>
                <dd className="num">{chosen?.roundTripPct != null ? `${chosen.roundTripPct.toFixed(2)}%` : "—"}</dd>
                <dt>{tx("报价时间", "Quoted")}</dt>
                <dd>{run && run.status === "done" ? (run.source === "live" ? ago(run.at, en, now) : tx(`${stamp(m.quotesAsOf, en)} 整点估算`, `${stamp(m.quotesAsOf, en)} hourly estimate`)) : "—"}</dd>
              </dl>
              {blocked && stale && !changed ? (
                <button className="primary full" onClick={() => setNonce((n) => n + 1)}>
                  {blocked}
                </button>
              ) : (
                <button className="primary full" disabled={!canOrder} onClick={confirm}>
                  {canOrder ? tx("确认模拟买入", "Confirm simulated buy") : blocked}
                </button>
              )}
              <p className="source">{tx("模拟交易：不会连接钱包，也不会动用任何资金。", "Simulated: no wallet is connected and no funds move.")}</p>
              {chosen && (
                <a className="text-link" href={jupiterLink(chosen.mint)} target="_blank" rel="noreferrer">
                  {tx(`想真买，去 Jupiter 自己下单`, `To buy for real, place it yourself on Jupiter`)} <ExternalLink size={14} />
                </a>
              )}
            </>
          )}
        </section>

        <button className="mobile-details full" aria-expanded={open} onClick={() => setOpen(!open)}>
          {tx("价格明细、金额曲线和其他交易场所", "Price details, size curve and other venues")}
          <ChevronDown size={18} />
        </button>
        <div className={"trade-details " + (open ? "open" : "")}>
          <Details run={run} symbol={symbol} amount={amount} />
        </div>
      </div>
    </>
  );
}

function Details({ run, symbol, amount }: { run: QuoteRun | null; symbol: string; amount: number | null }) {
  const tx = useTx(), m = useMarket(), en = useContext(Lang), now = useNow();
  const s = findStock(m, symbol);
  const best = run?.ranked.best;
  return (
    <>
      <section className="card table-wrap">
        <h3>{tx("价格明细", "Price details")}</h3>
        <table>
          <thead>
            <tr>
              <th>{tx("发行方", "Issuer")}</th>
              <th className="n">{tx("每枚价格", "Price per token")}</th>
              <th className="n">{tx("到手", "You get")}</th>
              <th className="n">{tx("马上卖回少多少", "Sell-back loss")}</th>
              <th>{tx("成交方式", "Route")}</th>
              <th className="n">{tx("持币地址数", "Holders")}</th>
              <th>{tx("代币地址", "Token address")}</th>
            </tr>
          </thead>
          <tbody>
            {(run?.ranked.rows ?? []).map((r) => (
              <tr key={r.issuer}>
                <td>
                  <IssuerName issuer={r.issuer} />
                </td>
                <td className="n num">{cash(r.price, 3)}</td>
                <td className="n num">{tokens(r.shares)}</td>
                <td className="n num">{r.roundTripPct != null ? r.roundTripPct.toFixed(2) + "%" : "—"}</td>
                <td>{r.method ? (r.method === "jupiterz" ? tx("做市商报价", "Market maker") : tx("链上池子", "Onchain pools")) : "—"}</td>
                <td className="n num">{r.holders?.toLocaleString() ?? "—"}</td>
                <td>
                  <a href={"https://solscan.io/token/" + r.mint} target="_blank" rel="noreferrer">
                    {r.mint.slice(0, 4)}…{r.mint.slice(-4)} <ExternalLink size={12} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="source">
          {tx(
            "“马上卖回少多少”：同一时刻，把买到的代币原样卖回 USDC 的报价，和花出去的金额相比。各家代币价格都贴近一股的价格，可以按一枚约等于一股理解，具体换算以发行方说明为准。",
            "Sell-back loss: the quote for selling the same tokens back to USDC at the same moment, compared with what you paid. Each token trades close to one share's price; see the issuer for the exact ratio.",
          )}
        </p>
        <details>
          <summary>{tx("看 Jupiter 原始返回", "Show raw Jupiter responses")}</summary>
          <pre>{JSON.stringify(run?.ranked.rows.map((r) => ({ issuer: r.issuer, ...(r.raw as object) })) ?? [], null, 2)}</pre>
        </details>
      </section>
      <div className="two-grid">
        <section className="card">
          <h3>{tx("现在贵不贵", "Is it expensive right now")}</h3>
          <p>
            {best?.deviation != null
              ? tx(`推荐的这家比参考价${best.deviation < 0 ? "便宜" : "贵"} ${Math.abs(best.deviation).toFixed(2)}%`, `The recommended issuer is ${Math.abs(best.deviation).toFixed(2)}% ${best.deviation < 0 ? "cheaper" : "pricier"} than reference`)
              : tx("暂时没法比较", "Nothing to compare yet")}
          </p>
          <div className="gauge">
            <div />
            <i style={{ left: `${50 + Math.max(-1, Math.min(1, best?.deviation || 0)) * 50}%`, background: colors[best?.issuer || "Backpack"] }} />
          </div>
          <div className="spread-labels">
            <small>{tx("便宜 1%", "1% cheaper")}</small>
            <small>{tx("贵 1%", "1% pricier")}</small>
          </div>
          <small className="source">{tx(`偏离参考价超过 ${LIMITS.maxDeviationPct}% 的报价不推荐`, `Quotes more than ${LIMITS.maxDeviationPct}% from reference are not recommended`)}</small>
        </section>
        <section className="card">
          <h3>{tx("金额变了，最优会换", "The best issuer changes with size")}</h3>
          <AmountChart symbol={symbol} amount={amount} />
          <small className="source">{tx(`整点报价：$1K、$10K、$50K 三档，${ago(m.quotesAsOf, en, now)}`, `Hourly quotes at $1K, $10K and $50K, ${ago(m.quotesAsOf, en, now)}`)}</small>
        </section>
      </div>
      <VenueTable stock={s} compact />
    </>
  );
}

function AmountChart({ symbol, amount }: { symbol: string; amount: number | null }) {
  const m = useMarket();
  const s = findStock(m, symbol);
  const ref = s.ref ?? 1;
  const vs = s.versions.filter((v) => v.iss !== "Securitize" && v.buy.some((p) => p));
  const devs = vs.flatMap((v) => v.buy.filter((p): p is number => !!p).map((p) => (p / ref - 1) * 100));
  const lo = Math.min(-0.2, ...devs), hi = Math.max(0.2, ...devs), y = (v: number) => 120 - ((v - lo) / (hi - lo)) * 100;
  const xs = [35, 211, 335];
  const ax = amount && amount >= 1000 && amount <= 50000 ? 35 + (Math.log(amount / 1000) / Math.log(50)) * 300 : null;
  return (
    <svg className="amount-chart" viewBox="0 0 400 160" role="img" aria-label="Price deviation by order size">
      <path d={`M35 ${y(0)}H340`} stroke="var(--line-strong)" />
      {ax !== null && <path d={`M${ax} 10V125`} stroke="var(--muted)" strokeDasharray="4 4" />}
      {vs.map((v) => (
        <g key={v.iss}>
          <polyline fill="none" stroke={colors[v.iss]} strokeWidth="2" points={v.buy.map((p, i) => (p ? `${xs[i]},${y((p / ref - 1) * 100)}` : "")).join(" ")} />
          <text x="342" y={y(((v.buy[2] ?? v.buy[1] ?? ref) / ref - 1) * 100)} fill={colors[v.iss]} fontSize="9">
            {v.iss}
          </text>
        </g>
      ))}
      {["$1K", "$10K", "$50K"].map((n, i) => (
        <text key={n} x={xs[i]} y="150" fill="var(--muted)" fontSize="11" textAnchor="middle">
          {n}
        </text>
      ))}
      <text x="0" y="18" fill="var(--muted)" fontSize="10">
        {pct(hi, 1)}
      </text>
      <text x="0" y="123" fill="var(--muted)" fontSize="10">
        {pct(lo, 1)}
      </text>
    </svg>
  );
}

/* ================= SELL ================= */
function Sell({ symbol }: { symbol: string }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow(1000);
  const holdings = useHoldings();
  const mine = holdings.filter((h) => h.symbol === symbol);
  const [id, setId] = useState<string | null>(mine[0]?.id ?? null);
  const h: Holding | undefined = mine.find((x) => x.id === id) ?? mine[0];
  const [text, setText] = useState(""),
    [nonce, setNonce] = useState(0),
    [state, setState] = useState<
      | { k: "idle" }
      | { k: "loading" }
      | { k: "ok"; key: string; at: number; usd: number; price: number; tokens: number }
      | { k: "failed" }
    >({ k: "idle" }),
    [receipt, setReceipt] = useState<null | { tokens: number; usd: number; issuer: string }>(null);
  const qty = h ? (text.trim() === "" ? h.tokens : Number(text)) : 0;
  const qtyOk = !!h && Number.isFinite(qty) && qty > 0 && qty <= h.tokens + 1e-9;
  const key = h ? `${h.id}|${qty}|${h.units?.checkedAt ?? ""}` : "";
  useEffect(() => {
    if (!h || !qtyOk) {
      setState({ k: "idle" });
      return;
    }
    let off = false;
    setState({ k: "loading" });
    const t = setTimeout(async () => {
      try {
        unitScale(h.units!);
        const r = await quoteSell({ iss: h.issuer, mint: h.mint, dec: h.dec, units: h.units }, qty, { timeoutMs: 6000 });
        if (!off) setState({ k: "ok", key, at: Date.now(), usd: r.usd, price: r.price, tokens: r.tokens });
      } catch {
        if (!off) setState({ k: "failed" });
      }
    }, 400);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [key, nonce]);
  let sellUnitsValid = false;
  try { sellUnitsValid = unitScale(h?.units!, now) === h?.multiplier; } catch {}
  const stale = state.k === "ok" && (now - state.at > QUOTE_TTL || !sellUnitsValid);
  const canSell = qtyOk && state.k === "ok" && state.key === key && !stale && !receipt;
  return (
    <>
      <aside>
        <div className="card order-card">
          <SideSwitch side="sell" symbol={symbol} />
          <StockSelect symbol={symbol} />
          {mine.length ? (
            <>
              <label>
                {tx("模拟持仓", "Simulated holding")}
                <select value={h?.id} onChange={(e) => (setId(e.target.value), setText(""), setReceipt(null))}>
                  {mine.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.issuer} · {tokens(x.tokens)} {tx("枚", "tokens")}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="qty">{tx("卖出数量（枚）", "Tokens to sell")}</label>
              <div className={"amount-input" + (!qtyOk ? " invalid" : "")}>
                <input id="qty" inputMode="decimal" placeholder={h ? tokens(h.tokens) : ""} value={text} onChange={(e) => (setText(e.target.value), setReceipt(null))} aria-invalid={!qtyOk} />
                <button className="text-link small" onClick={() => setText("")}>
                  {tx("全部", "All")}
                </button>
              </div>
              <small className={qtyOk ? "hint" : "error"}>{qtyOk ? tx("留空就是全部卖出", "Leave empty to sell everything") : tx(`最多能卖 ${h ? tokens(h.tokens) : 0} 枚`, `You can sell up to ${h ? tokens(h.tokens) : 0}`)}</small>
            </>
          ) : (
            <div className="empty">
              <p>{tx(`还没有 ${symbol} 的模拟持仓。先模拟买一笔，才能卖。`, `No simulated ${symbol} holding yet. Buy one first, then you can sell it.`)}</p>
              <button className="primary" onClick={() => (setQuery({ side: undefined }), dispatchEvent(new Event("ww:route")))}>
                {tx("去买入", "Go to buy")}
              </button>
            </div>
          )}
          <small className="source">{tx("卖出只能卖你持有的那一家发行方的代币。", "You can only sell the issuer's token you hold.")}</small>
        </div>
        <ReferenceCard symbol={symbol} />
      </aside>
      <div className="trade-content">
        <section className={"card order" + (receipt ? " receipt" : "")} aria-live="polite">
          {receipt ? (
            <>
              <Check size={28} />
              <h2>{tx(`已模拟卖出 ${tokens(receipt.tokens)} 枚 ${symbol}（${receipt.issuer}）`, `Simulated sell: ${tokens(receipt.tokens)} ${symbol} tokens from ${receipt.issuer}`)}</h2>
              <p>{tx(`收回 ${cash(receipt.usd, 2)} USDC，持仓已扣除。没有动用任何资金，也没有链上交易。`, `Received ${cash(receipt.usd, 2)} USDC; the holding has been reduced. No funds moved and nothing was sent onchain.`)}</p>
              <div className="actions">
                <button onClick={() => (setQuery({ side: undefined }), dispatchEvent(new Event("ww:route")))}>{tx("回去买入", "Back to buy")}</button>
              </div>
            </>
          ) : !h ? (
            <h2>{tx("先有持仓，才能卖", "You need a holding to sell")}</h2>
          ) : (
            <>
              <h3>{tx("确认这一单", "Confirm this order")}</h3>
              <dl className="summary">
                <dt>{tx("方向", "Side")}</dt>
                <dd>{tx("卖出", "Sell")}</dd>
                <dt>{tx("股票", "Stock")}</dt>
                <dd>{symbol}</dd>
                <dt>{tx("发行方", "Issuer")}</dt>
                <dd>
                  <IssuerName issuer={h.issuer} />
                </dd>
                <dt>{tx("卖出数量", "Tokens")}</dt>
                <dd className="num">{qtyOk ? tokens(qty) : "—"}</dd>
                <dt>{tx("预计收回", "You receive about")}</dt>
                <dd className="num">{state.k === "ok" ? `${cash(state.usd, 2)} USDC` : state.k === "loading" ? tx("询价中", "Quoting") : state.k === "failed" ? tx("没拿到报价", "No quote") : "—"}</dd>
                <dt>{tx("当初买入花了", "You paid")}</dt>
                <dd className="num">{qtyOk ? cash((h.cost * qty) / h.tokens, 2) : "—"}</dd>
                <dt>{tx("报价时间", "Quoted")}</dt>
                <dd>{state.k === "ok" ? ago(state.at, en, now) : "—"}</dd>
              </dl>
              {state.k === "failed" || stale ? (
                <button className="primary full" onClick={() => setNonce((n) => n + 1)}>
                  {stale ? tx("报价已过期，重新询价", "Quote expired, ask again") : tx("没拿到卖出报价，重新询价", "No sell quote, ask again")}
                </button>
              ) : (
                <button
                  className="primary full"
                  disabled={!canSell}
                  onClick={() => {
                    if (!canSell || state.k !== "ok" || Date.now() - state.at >= QUOTE_TTL) return;
                    try { if (unitScale(h.units!) !== h.multiplier) return; } catch { return; }
                    reduceHolding(h.id, state.tokens / (h.multiplier ?? 1));
                    setReceipt({ tokens: state.tokens, usd: state.usd, issuer: h.issuer });
                    setText("");
                  }}
                >
                  {canSell ? tx("确认模拟卖出", "Confirm simulated sell") : tx("正在询价…", "Getting a quote…")}
                </button>
              )}
              <p className="source">{tx("模拟交易：不会连接钱包，也不会动用任何资金。", "Simulated: no wallet is connected and no funds move.")}</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
