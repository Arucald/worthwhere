import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, RotateCw } from "lucide-react";
import { colors, LIMITS, unitScale, assertUnitsTradable, unitsTransition, type Ranked, type BuyQuote, type MintUnits } from "../../../packages/quotes/src/index";
import { Lang, sp, useTx, cash, usd, tokens, pct, ago, stamp, useNow, go, setQuery, IssuerName, type Route } from "./core";
import { useMarket, findStock, hourlyBasis } from "./marketData";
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
  failReason,
  type FailReason,
  type QuoteRun,
  type Holding,
} from "./live";
import { verdictText, SourceLine, failText } from "./Home";
import { VenueTable } from "./Market";

const jupiterLink = (mint: string) => `https://jup.ag/swap/USDC-${mint}`;
/** Each issuer's own page on who can hold and trade its tokens. */
export const ISSUER_RULES: Record<string, string> = {
  xStocks: "https://docs.xstocks.fi/docs/frequently-asked-questions",
  Ondo: "https://ondo.finance/ondo-stocks",
  Backpack: "https://wallet.backpack.exchange/tokenized-stocks",
  Securitize: "https://securitize.io/investments/stocks",
};
/** Round-trip quote gap with its sign kept. A negative value is never presented as a gain. */
function roundTrip(x: number, tx: (z: string, e: string) => string) {
  return x < 0 ? tx(`${x.toFixed(2)}%（卖回报价略高，不是收益）`, `${x.toFixed(2)}% (sell-back quote slightly higher; not a gain)`) : `${x.toFixed(2)}%`;
}
const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour12: false });
const routeName = (router: string, tx: (z: string, e: string) => string) =>
  router === "jupiterz" ? tx("做市商报价", "market maker") : router ? tx("链上池子", "onchain pools") : "—";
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
      <small className="source">
        {m.mode === "live"
          ? tx(`CoinGecko · ${sp(ago(m.asOf, en, now))}更新`, `CoinGecko · updated ${ago(m.asOf, en, now)}`)
          : tx(`CoinGecko · ${sp(stamp(m.asOf, en))}的数据快照`, `CoinGecko · snapshot from ${stamp(m.asOf, en)}`)}
      </small>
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
  try { unitsValid = selectedMultiplier === assertUnitsTradable(findStock(m, symbol).versions.find(v => v.mint === chosen?.mint)?.units!, now); } catch {}
  const unitsOff = !!(run && run.source === "live" && chosen && !unitsValid);
  const stale = run ? now - run.at > QUOTE_TTL || unitsOff : false;
  const changed = typed !== (run?.amount ?? null);
  const canOrder = !!(run && run.status === "done" && run.source === "live" && chosen && !stale && !changed && !receipt);
  const transition = run?.cause === "units-transition" || unitsTransition(findStock(m, symbol).versions.find(v => v.mint === chosen?.mint)?.units, now);
  const blocked = transition ? failText("units-transition", tx) : run?.status === "failed" && run.cause ? failText(run.cause, tx) : typed === null
    ? tx("先填一个有效金额", "Enter a valid amount first")
    : !run || run.status === "loading"
      ? tx("正在询价…", "Getting quotes…")
      : changed
        ? tx("金额改了，等新报价", "Amount changed, waiting for new quotes")
        : run.source === "snapshot"
          ? tx("这是数据快照，只能看，不能下单", "This is a data snapshot: view only, no ordering")
          : run.source !== "live"
            ? (run.cause === "units" || run.cause === "units-transition")
              ? tx("数量换算信息过期，暂不能下单", "Quantity conversion is out of date, ordering is off")
              : tx("现在拿不到实时报价，不能下单", "Live quotes are unavailable, so ordering is off")
            : !chosen
              ? tx("这次没有符合比较条件的发行方", "No issuer meets the comparison rules this time")
              : unitsOff
                ? tx("数量换算信息过期，重新询价", "Quantity conversion is out of date, ask again")
                : stale
                  ? tx("报价已过期，重新询价", "Quote expired, ask again")
                  : "";
  function confirm() {
    if (!canOrder || !run || !chosen || Date.now() - run.at >= QUOTE_TTL) return;
    const v = findStock(m, symbol).versions.find((x) => x.iss === chosen.issuer)!;
    try { if (assertUnitsTradable(v.units!) !== selectedMultiplier) return; } catch { return; }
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
              <h2>{typed === null ? tx("先填一个有效金额，再比价", "Enter a valid amount to compare") : run?.status === "done" ? verdictText(run, tx) : run?.status === "failed" ? (run.cause ? failText(run.cause, tx) : tx("这次一家都没有返回报价", "No issuer answered this time")) : tx("正在询价…", "Getting quotes…")}</h2>
            </div>
          </div>
          {typed === null ? null : run?.status === "failed" ? (
            <div className="empty">
              <p>
                {run.cause === "limited"
                  ? tx("Jupiter 暂时限流了，等几秒再问。你的金额和股票都还在。", "Jupiter is rate-limiting for now. Wait a few seconds and ask again; your stock and amount are kept.")
                  : run.cause === "units-transition"
                    ? failText(run.cause, tx)
                    : run.cause === "units"
                    ? tx("代币的数量换算信息过期了，等数据更新后再问。你的金额和股票都还在。", "The tokens' quantity conversion is out of date. Ask again after the data updates; your stock and amount are kept.")
                    : tx("可能是网络或 Jupiter 一时太忙。你的金额和股票都还在，可以直接再问一次。", "The network or Jupiter may be busy. Your stock and amount are kept; you can ask again.")}
              </p>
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
                <span className="n">{tx("少拿（按参考价）", "Fewer, at reference")}</span>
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
                            ? tx("需开户和白名单，本站不比较", "Needs an account and whitelist; not compared here")
                            : run?.source === "snapshot"
                              ? r.reason ? tx("快照估算，不推荐", "Snapshot estimate, not recommended") : tx("快照估算", "Snapshot estimate")
                              : r.reason ? tx("整点估算，不推荐", "Hourly estimate, not recommended") : tx("整点估算", "Hourly estimate")
                          : st.state === "waiting"
                          ? tx("询价中", "Quoting")
                          : st.state === "failed"
                            ? failText(st.why, tx)
                            : r?.reason === "whitelist"
                              ? tx("需开户和白名单，本站不比较", "Needs an account and whitelist; not compared here")
                              : r?.reason === "exit-loss"
                                ? tx(`往返报价差 ${r.roundTripPct!.toFixed(2)}%，超过 ${LIMITS.maxRoundTripPct}%，不推荐`, `Round-trip quote gap ${r.roundTripPct!.toFixed(2)}%, over ${LIMITS.maxRoundTripPct}%; not recommended`)
                                : r?.reason === "no-exit"
                                  ? tx("没拿到卖回报价，不推荐", "No sell-back quote, not recommended")
                                  : r?.reason === "deviation"
                                    ? tx(`比参考价${r.deviation! > 0 ? "贵" : "便宜"} ${Math.abs(r.deviation!).toFixed(1)}%，不推荐`, `${Math.abs(r.deviation!).toFixed(1)}% off the reference, not recommended`)
                                    : r?.reason === "no-reference"
                                      ? tx("暂时没有参考价", "No reference price")
                                      : r === ranked?.best
                                        ? tx("到手最多", "Most tokens")
                                        : tx("有报价", "Quoted")}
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
                            <b className="num">{usd(r.lossUsd ?? 0)}</b>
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
          {typed !== null && run && (
            <p className="source">
              {tx("“少拿”是同样花这笔钱，比到手最多的那家少拿的代币数，按参考价折成美元。", "“Fewer” is how many fewer tokens the same money gets than the top issuer, valued at the reference price.")}{tx("", " ")}
              {tx("有报价只说明 Jupiter 能给出这笔兑换的价格，不代表你的地区和账户能买。各家规定：", "A quote only means Jupiter can price this swap, not that your region or account can buy. Issuer rules: ")}
              {Object.entries(ISSUER_RULES).map(([iss, url], i, all) => (
                <React.Fragment key={iss}>
                  <a className="text-link inline" href={url} target="_blank" rel="noreferrer">{iss}</a>
                  {i < all.length - 1 ? tx("、", ", ") : tx("。", ".")}
                </React.Fragment>
              ))}
            </p>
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
                <dt>{tx("往返报价差", "Round-trip quote gap")}</dt>
                <dd className="num">{chosen?.roundTripPct != null ? roundTrip(chosen.roundTripPct, tx) : "—"}</dd>
                <dt>{tx("报价时间", "Quoted")}</dt>
                <dd>{run && run.status === "done" ? (run.source === "live" ? ago(run.at, en, now) : run.source === "snapshot" ? tx(`${stamp(m.quotesAsOf, en)} 快照估算`, `${stamp(m.quotesAsOf, en)} snapshot estimate`) : tx(`${stamp(m.quotesAsOf, en)} 整点估算`, `${stamp(m.quotesAsOf, en)} hourly estimate`)) : "—"}</dd>
              </dl>
              {selectedState?.state === "ok" && run?.source === "live" && <QuoteEvidence q={selectedState.quote} units={findStock(m, symbol).versions.find((v) => v.mint === chosen?.mint)?.units} />}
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

/** How the selected quote's numbers were made: two separate requests, the quantity conversion, and which costs are known. */
function QuoteEvidence({ q, units }: { q: BuyQuote; units?: MintUnits }) {
  const tx = useTx(), en = useContext(Lang);
  const c = q.buy.costs;
  const dec = units?.decimals ?? null;
  const rawTokens = q.tokens / q.multiplier;
  const minTokens = c.minimumOutRaw && dec != null && c.minimumOutRaw !== q.buy.outAmountRaw ? (Number(c.minimumOutRaw) / 10 ** dec) * q.multiplier : null;
  return (
    <details className="evidence">
      <summary>{tx("这些数字怎么来的", "Where these numbers come from")}</summary>
      <dl className="summary">
        <dt>{tx("买入询价", "Buy quote")}</dt>
        <dd>{`${clock(q.buy.at)} · ${routeName(q.buy.router, tx)}`}</dd>
        <dt>{tx("卖回询价", "Sell-back quote")}</dt>
        <dd>{q.sell ? `${clock(q.sell.at)} · ${routeName(q.sell.router, tx)}` : tx("没拿到", "None")}</dd>
      </dl>
      <p className="source">
        {tx(
          "往返报价差来自这两次各自独立的询价。买入并没有成交，卖回报价也不反映买完之后的池子，所以它不是实际损失，负数也不是收益。",
          "The round-trip gap comes from these two separate quotes. The buy did not execute, and the sell-back quote does not reflect the pool after a buy, so it is not a realised loss, and a negative value is not a gain.",
        )}
      </p>
      <dl className="summary">
        <dt>{tx("数量换算", "Quantity")}</dt>
        <dd className="num">{`${tokens(rawTokens)} × ${q.multiplier.toFixed(6)} = ${tokens(q.tokens)}`}</dd>
        <dt>{tx("报价已包含", "Included in the quote")}</dt>
        <dd>{c.feeBps != null ? tx(`Jupiter 交易费 ${(c.feeBps / 100).toFixed(2)}%`, `Jupiter fee ${(c.feeBps / 100).toFixed(2)}%`) : tx("接口没有返回费率", "No fee rate returned")}</dd>
        <dt>{tx("钱包相关费用", "Wallet costs")}</dt>
        <dd>
          {c.walletCostsKnown
            ? `${((c.signatureLamports ?? 0) + (c.priorityLamports ?? 0) + (c.rentLamports ?? 0)) / 1e9} SOL`
            : tx("未知", "Unknown")}
        </dd>
        <dt>{tx("滑点容忍度", "Slippage tolerance")}</dt>
        <dd>
          {minTokens != null
            ? tx(`${(c.slippageBps ?? 0) / 100}%，最低到手 ${tokens(minTokens)} 枚（接口阈值，不是承诺）`, `${(c.slippageBps ?? 0) / 100}%, minimum ${tokens(minTokens)} tokens (an API threshold, not a promise)`)
            : tx("未设置", "Not set")}
        </dd>
        <dt>{tx("Jupiter 估算的价格影响", "Jupiter's price impact estimate")}</dt>
        <dd className="num">{c.priceImpactPercent != null ? pct(c.priceImpactPercent) : "—"}</dd>
      </dl>
      <p className="source">
        {tx(
          `链上原始数量乘以发行方在 Solana 上设的数量系数，得到显示数量；系数随分红和拆股调整${units ? `，${sp(stamp(units.checkedAt, en))}核对` : ""}。当前询价没有连接钱包，也不生成交易，所以网络费、优先费和账户租金未知；真实下单前以钱包显示为准。`,
          `The onchain raw amount times the issuer's Solana quantity multiplier gives the displayed amount; the multiplier changes with dividends and splits${units ? `, checked ${stamp(units.checkedAt, en)}` : ""}. This walletless quote does not build a transaction, so network, priority and rent costs are unknown; check your wallet before a real trade.`,
        )}
      </p>
    </details>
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
              <th className="n">{tx("往返报价差", "Round-trip gap")}</th>
              <th className="n">{tx("数量系数", "Multiplier")}</th>
              <th>{tx("报价来源（买 / 卖回）", "Quote source (buy / sell-back)")}</th>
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
                <td className="n num">{typeof (r.raw as any)?.multiplier === "number" ? (r.raw as any).multiplier.toFixed(4) : "—"}</td>
                <td>{r.method ? `${routeName(r.method, tx)} / ${routeName(String((r.raw as any)?.sell?.router ?? ""), tx)}` : tx("估算", "Estimate")}</td>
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
            "往返报价差：先问买入，再另问把同样数量卖回 USDC，两次报价和投入相比；不是成交后的实际损失。到手数量已按每个代币在 Solana 上的数量系数换算，系数随分红、拆股调整，所以每枚价格能和参考价比较。代币不是股票本身：持有人权利、赎回方式和地区限制各家不同，以发行方说明为准。",
            "Round-trip gap: a buy quote, then a separate quote to sell the same amount back to USDC, compared with what you put in; not a realised loss. Token amounts use each token's Solana quantity multiplier, which changes with dividends and splits, so the price per token can be compared with the reference. A token is not the share itself: holder rights, redemption and regional limits differ by issuer; see each issuer's terms.",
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
          <small className={"source" + (m.mode === "live" ? "" : " warn")}>{tx(`$1K、$10K、$50K 三档，${hourlyBasis(m, en, now)}`, `$1K, $10K and $50K, ${hourlyBasis(m, en, now)}`)}</small>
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
      | { k: "failed"; why: FailReason }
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
        assertUnitsTradable(h.units!);
        const r = await quoteSell({ iss: h.issuer, mint: h.mint, dec: h.dec, units: h.units }, qty, { timeoutMs: 6000 });
        if (!off) setState({ k: "ok", key, at: Date.now(), usd: r.usd, price: r.price, tokens: r.tokens });
      } catch (e) {
        if (!off) setState({ k: "failed", why: failReason(e) });
      }
    }, 400);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [key, nonce]);
  let sellUnitsValid = false;
  try { sellUnitsValid = assertUnitsTradable(h?.units!, now) === h?.multiplier; } catch {}
  // Without valid units the holding is shown in raw onchain amounts and cannot be sold.
  const unitsOk = (() => { try { unitScale(h?.units!, now); return true; } catch { return false; } })();
  const sellTransition = unitsTransition(h?.units, now);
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
                      {x.issuer} · {tokens(x.tokens)} {tx("枚", "tokens")}{unitsOk ? "" : tx("（未换算）", " (not converted)")}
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
                <dd className="num">{!unitsOk ? tx("数量换算信息过期", "Quantity conversion out of date") : state.k === "ok" ? `${cash(state.usd, 2)} USDC` : state.k === "loading" ? tx("询价中", "Quoting") : state.k === "failed" ? failText(state.why, tx) : "—"}</dd>
                <dt>{tx("当初买入花了", "You paid")}</dt>
                <dd className="num">{qtyOk ? cash((h.cost * qty) / h.tokens, 2) : "—"}</dd>
                <dt>{tx("报价时间", "Quoted")}</dt>
                <dd>{state.k === "ok" ? ago(state.at, en, now) : "—"}</dd>
              </dl>
              {sellTransition ? (
                <button className="primary full" disabled>{failText("units-transition", tx)}</button>
              ) : !unitsOk ? (
                <button className="primary full" disabled>
                  {tx("数量换算信息过期，暂不能卖出", "Quantity conversion is out of date, selling is off")}
                </button>
              ) : state.k === "failed" || stale ? (
                <button className="primary full" onClick={() => setNonce((n) => n + 1)}>
                  {stale ? tx("报价已过期，重新询价", "Quote expired, ask again") : tx("没拿到卖出报价，重新询价", "No sell quote, ask again")}
                </button>
              ) : (
                <button
                  className="primary full"
                  disabled={!canSell}
                  onClick={() => {
                    if (!canSell || state.k !== "ok" || Date.now() - state.at >= QUOTE_TTL) return;
                    try { if (assertUnitsTradable(h.units!) !== h.multiplier) return; } catch { return; }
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
