import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, RotateCw } from "lucide-react";
import { colors, LIMITS, RESTRICTED, unitScale, assertUnitsTradable, unitsTransition, type Ranked, type BuyQuote, type MintUnits } from "../../../packages/quotes/src/index";
import { Lang, sp, useTx, cash, usd, tokens, pct, ago, stamp, useNow, go, setQuery, IssuerName, IssuerMark, StockMark, TokenIcon, Dialog, issuerVar, Count, Spark, Delta, type Route } from "./core";
import { useLookalikes } from "./lookalikes";
import { useVenueCells, aggCells, type Cell } from "./venues";
import { QuoteGrid, Burst, cellVenue } from "./QuoteGrid";
import { SlideToBuy, WalletFlow } from "./SlideBuy";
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
import { verdict, rowTag, reasonText, SourceLine, failText } from "./verdicts";
import { Reasons } from "./checks";
import { PoolTable } from "./Market";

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
  const picked = m.stocks.some((s) => s.tic === route.q.get("symbol")) ? route.q.get("symbol")! : null;
  const side = route.q.get("side") === "sell" ? "sell" : "buy";
  if (!picked && side === "buy") return <main className="trade-pick"><StockPicker /></main>;
  const symbol = picked ?? "NVDA";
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
  const s = findStock(m, symbol);
  const n = s.versions.filter((v) => !RESTRICTED.has(v.iss)).length;
  return (
    <div className="field">
      <span className="field-label">{tx("股票", "Stock")}</span>
      <label className="stock-pick">
        <StockMark tic={s.tic} size={36} />
        <span className="stock-pick-text"><span><b className="num">{s.tic}</b> {en ? s.en : s.cn}</span><small>{tx(`Solana 上 ${n} 个正版`, `${n} official versions`)}</small></span>
        <ChevronDown size={16} aria-hidden="true" />
        <select
          aria-label={tx("股票", "Stock")}
          value={symbol}
          onChange={(e) => {
            setQuery({ symbol: e.target.value, issuer: undefined, run: undefined });
            dispatchEvent(new Event("ww:route"));
          }}
        >
          {m.stocks.map((x) => (
            <option key={x.tic} value={x.tic}>
              {x.tic} · {en ? x.en : x.cn}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
/* ================= BUY ================= */
function Buy({ symbol, route }: { symbol: string; route: Route }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow(1000);
  const initial: number | null = null;
  const [text, setText] = useState(initial ? String(initial) : ""),
    [amount, setAmount] = useState<number | null>(initial),
    [nonce, setNonce] = useState(0),
    [override, setOverride] = useState<QuoteRun | null>(null),
    [picked, setPicked] = useState<string | null>(route.q.get("issuer")),
    [receipt, setReceipt] = useState<null | { issuer: string; tokens: number; amount: number; symbol: string }>(null),
    [open, setOpen] = useState(false),
    [manualN, setManualN] = useState(0),
    [t0, setT0] = useState(() => Date.now()),
    // Nothing is quoted until the person asks: a link may pre-fill the stock and amount, but only run=1 starts at once.
    // Nothing is quoted until the person presses Compare, however they arrived.
    [started, setStarted] = useState(false),
    [wallet, setWallet] = useState(false),
    [won, setWon] = useState<{ edge: number; worst: string } | null>(null);
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => { if (route.q.get("run") || route.q.get("amount")) setQuery({ run: undefined, amount: undefined }); }, []);
  const typed = parseAmount(text);
  useEffect(() => {
    const id = setTimeout(() => {
      setAmount(typed);
      if (typed) setQuery({ amount: typed });
    }, 500);
    return () => clearTimeout(id);
  }, [text]);
  const [auto, setAuto] = useState(false);
  const autoCount = useRef(0);
  const live = useQuotes(m, symbol, started ? amount : null, nonce);
  const fresh = override && live && override.symbol === live.symbol && override.amount === live.amount && override.at >= live.at ? override : live;
  // While an automatic refresh is under way, keep showing the last answer instead of flashing back to "asking".
  const prev = useRef<QuoteRun | null>(null);
  if (fresh?.status === "done") prev.current = fresh;
  const refreshing = auto && fresh?.status === "loading";
  const run = refreshing && prev.current && prev.current.symbol === fresh!.symbol && prev.current.amount === fresh!.amount ? prev.current : fresh;
  useEffect(() => { if (fresh?.status !== "loading") setAuto(false); }, [fresh?.status]);
  useEffect(() => setOverride(null), [symbol, amount, nonce]);
  useEffect(() => { autoCount.current = 0; }, [symbol, amount]);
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
  // The issuer × venue grid: Jupiter's own route per issuer plus live single-venue quotes.
  const venueKey = `${symbol}|${amount}|${manualN}`;
  useEffect(() => setT0(Date.now()), [venueKey]);
  const venueCells = useVenueCells(m, symbol, amount, venueKey, started && !(run && run.status === "done" && run.source !== "live"));
  const cells: Cell[] = [...aggCells(run), ...venueCells];
  const okCells = cells.filter((c) => c.state === "ok" && c.tokens! > 0);
  const cooking = started && typed !== null && !receipt && run?.status !== "failed" &&
    (!run || (run.status === "loading" && !refreshing) || venueCells.some((c) => c.state === "waiting") || now - t0 < 2600);
  const bestCell = chosen ? okCells.filter((c) => c.issuer === chosen.issuer).sort((a, b) => b.tokens! - a.tokens!)[0] ?? null : null;
  const bestTokens = bestCell?.tokens ?? chosen?.shares ?? 0;
  const lowest = [...okCells].sort((a, b) => a.tokens! - b.tokens!)[0] ?? null;
  const worstCell = lowest && bestCell && lowest.key !== bestCell.key && lowest.tokens! < bestTokens ? lowest : null;
  const refPx = chosen ? (chosen.reference ?? chosen.price) : 0;
  const edge = worstCell ? (bestTokens - worstCell.tokens!) * refPx : 0;
  const syms = Object.fromEntries(findStock(m, symbol).versions.filter((x) => !RESTRICTED.has(x.iss)).map((x) => [x.iss, x.sym]));
  const answered = cells.filter((c) => c.state !== "waiting").length;
  const poolNames = [...new Set(venueCells.map((c) => c.venue))].slice(0, 3).join(tx("、", ", "));
  const frac = cells.length ? answered / cells.length : 0;
  const cookStep = frac < 0.25 ? tx("核对正版合约，排除冒名代币…", "Checking official contracts, dropping lookalikes…")
    : frac < 0.55 ? tx("问 Jupiter 和做市商…", "Asking Jupiter and its market makers…")
    : frac < 1 ? tx(`问 ${poolNames || "各个池子"}…`, `Asking ${poolNames || "each pool"}…`)
    : tx("算卖回成本，挑出最值的那一个…", "Working out sell-back costs and picking the best…");
  /** Why the current quote can't be signed any more, or null when it can. Checked when the person signs. */
  function signBlock(): string | null {
    if (!canOrder || !run || !chosen || Date.now() - run.at >= QUOTE_TTL) return tx("报价已经过期。关掉这个窗口，等它自动刷新后再滑一次。", "The quote has expired. Close this, let it refresh, then slide again.");
    const v = findStock(m, symbol).versions.find((x) => x.iss === chosen.issuer)!;
    try { if (assertUnitsTradable(v.units!) !== selectedMultiplier) return tx("这个代币的数量换算刚变过，重新询价后再买。", "This token's unit conversion just changed; ask again first."); } catch { return tx("数量换算信息过期，重新询价后再买。", "Quantity conversion is out of date; ask again first."); }
    return null;
  }
  function confirm() {
    if (!run || !chosen) return;
    const v = findStock(m, symbol).versions.find((x) => x.iss === chosen.issuer)!;
    addHolding({ symbol, issuer: chosen.issuer, mint: chosen.mint, dec: v.dec, multiplier: selectedMultiplier!, tokens: bestTokens, cost: run.amount,
      edgeUsd: Math.max(0, edge), worstIssuer: worstCell ? tx(`在 ${cellVenue(worstCell, tx)} 买 ${worstCell.issuer} 版`, `${worstCell.issuer} via ${cellVenue(worstCell, tx)}`) : undefined });
    setReceipt({ issuer: chosen.issuer, tokens: bestTokens, amount: run.amount, symbol });
    setWon(worstCell && edge >= 0.01 ? { edge, worst: tx(`在 ${cellVenue(worstCell, tx)} 买 ${worstCell.issuer} 版`, `${worstCell.issuer} via ${cellVenue(worstCell, tx)}`) } : null);
    // Put the receipt in view under the wallet window, so closing it reveals the receipt in place.
    requestAnimationFrame(() => { const el = resultRef.current; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 24, behavior: "instant" as ScrollBehavior }); });
  }
  /** After the wallet closes, bring the receipt into view where the result was, instead of wherever focus lands. */
  const showReceipt = () => {
    setWallet(false);
    requestAnimationFrame(() => requestAnimationFrame(() => { const el = resultRef.current; if (el && Math.abs(el.getBoundingClientRect().top - 24) > 4) window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 24, behavior: "instant" as ScrollBehavior }); }));
  };
  const start = () => {
    if (typed === null) return;
    setAmount(typed);
    setQuery({ amount: typed });
    setReceipt(null);
    setStarted(true);
    setManualN((n) => n + 1);
    setT0(Date.now());
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  const v = ranked ? verdict(ranked, tx) : null;
  const best = ranked?.best ?? null;
  const name0 = en ? findStock(m, symbol).en : findStock(m, symbol).cn;
  const name = !en && /^[A-Za-z]/.test(name0) ? " " + name0 : name0;
  const chosenRouter = selectedState?.state === "ok" ? selectedState.quote.buy.router : chosen?.method ?? "";
  const vsBest = chosen && best && chosen !== best ? (best.shares - chosen.shares) * (best.reference ?? best.price) : 0;
  const avoid = ranked && !ranked.close && ranked.worst && ranked.worst !== chosen ? ranked.worst : null;
  const quotedAgo = run && run.status === "done" && run.source === "live" ? Math.max(0, Math.round((now - run.at) / 1000)) : null;
  // Refresh an expired live quote by itself, a few times, while the page is open and nothing was bought.
  useEffect(() => {
    if (!stale || unitsOff || receipt || changed || run?.source !== "live" || refreshing || document.hidden || autoCount.current >= 6) return;
    autoCount.current += 1;
    setAuto(true);
    setNonce((n) => n + 1);
  }, [stale]);
  const asked = findStock(m, symbol).versions.filter((x) => !RESTRICTED.has(x.iss)).length;
  const manual = () => { autoCount.current = 0; setAuto(false); setNonce((n) => n + 1); setManualN((n) => n + 1); };
  return (
    <>
      <aside>
        <div className="card order-card">
          <SideSwitch side="buy" symbol={symbol} />
          <StockSelect symbol={symbol} />
          <label htmlFor="amount">{tx("金额（USDC）", "Amount (USDC)")}</label>
          <div className={"amount-input" + (typed === null && text.trim() ? " invalid" : "")}>
            <span>$</span>
            <input
              id="amount"
              inputMode="decimal"
              autoComplete="off"
              value={text}
              aria-invalid={typed === null}
              aria-describedby="amount-help"
              autoFocus={!initial}
              placeholder={tx("比如 1000", "e.g. 1000")}
              onKeyDown={(e) => { if (e.key === "Enter" && !started) start(); }}
              onChange={(e) => {
                setText(e.target.value);
                setReceipt(null);
              }}
            />
          </div>
          <small id="amount-help" className={typed === null && text.trim() ? "error" : "hint"}>
            {typed === null ? tx(`填 ${cash(MIN_AMOUNT)} 到 ${cash(MAX_AMOUNT)} 之间的金额`, `Enter ${cash(MIN_AMOUNT)} to ${cash(MAX_AMOUNT)}`) : " "}
          </small>
          <div className="chips">
            {[1000, 10000, 50000].map((n) => (
              <button key={n} aria-pressed={typed === n} onClick={() => (setText(String(n)), setReceipt(null))}>
                {`$${n / 1000}K`}
              </button>
            ))}
          </div>
          {started ? (
            <button className="full" disabled={!amount || run?.status === "loading" || refreshing} onClick={() => (manual(), setReceipt(null))}>
              <RotateCw size={16} />
              {tx("重新询价", "Ask again")}
            </button>
          ) : (
            <button className="full primary" disabled={typed === null} onClick={start}>{tx("开始比价", "Compare now")}</button>
          )}
          <SourceLine run={run} />
        </div>
      </aside>

      <div className="trade-content">
        <section ref={resultRef} className={"card result" + (receipt ? " receipt" : "") + (cooking ? " cooking" : "") + (!started ? " idle-card" : "")} aria-live="polite">
          {chosen && <Burst fire={receipt ? "r" + venueKey : !cooking && run?.status === "done" && run.source === "live" && edge >= 0.01 ? venueKey : null} issuer={receipt?.issuer ?? chosen.issuer} />}
          {receipt ? (
            <>
              <span className="receipt-check" aria-hidden="true"><Check size={30} /></span>
              <h2>{tx(`已模拟买入 ${tokens(receipt.tokens)} 枚 ${findStock(m, receipt.symbol).versions.find((x) => x.iss === receipt.issuer)?.sym ?? receipt.symbol}`, `Simulated buy: ${tokens(receipt.tokens)} ${findStock(m, receipt.symbol).versions.find((x) => x.iss === receipt.issuer)?.sym ?? receipt.symbol}`)}</h2>
              {won && <p className="receipt-win">{tx("比最差的选择多拿", "More than the worst choice")} <b className="num">+{usd(won.edge)}</b><small>{tx(`最差的选择是${won.worst}`, `The worst choice: ${won.worst}`)}</small></p>}
              <p>{tx(`记作花了 ${cash(receipt.amount)}，已经放进你的模拟持仓，之后按实时报价算现在值多少。比赛版只做模拟，没有花真钱，也没有上链。`, `Recorded as ${cash(receipt.amount)} and added to your simulated portfolio, valued at live quotes from now on. This contest build only simulates: no real money, nothing onchain.`)}</p>
              <div className="actions">
                <button className="primary" onClick={() => go("/portfolio")}>{tx("看我的持仓", "See my portfolio")}</button>
                <button onClick={() => (setReceipt(null), setStarted(false), setText(""), setQuery({ amount: undefined }))}>{tx("再比一笔", "Compare another")}</button>
                <button onClick={() => (setQuery({ side: "sell" }), dispatchEvent(new Event("ww:route")))}>{tx("去卖出", "Go to sell")}</button>
              </div>
            </>
          ) : !started || typed === null ? (
            <Idle symbol={symbol} typed={typed} onStart={start} />
          ) : run?.status === "failed" ? (
            <>
              <h2 className="result-wait">{run.cause ? failText(run.cause, tx) : tx("这次一家都没回话", "No issuer answered this time")}</h2>
              <p>{tx("你的金额和股票都还在，可以直接再问一次。", "Your stock and amount are kept; ask again.")}</p>
              <button className="primary" onClick={manual}>{tx("重新询价", "Ask again")}</button>
            </>
          ) : cooking || !run ? (
            <div className="cook">
              <p className="lead">{tx(`用 ${cash(typed)} 买${name}`, `Putting ${cash(typed)} into ${name}`)}</p>
              <div className="cook-head">
                <h2 className="cook-step" key={cookStep}>{cookStep}</h2>
                <p className="cook-count num"><b>{answered}</b>/{Math.max(cells.length, asked)} <span>{tx("个报价", "quotes")}</span></p>
              </div>
              <div className="cook-bar" aria-hidden="true"><i style={{ width: `${Math.max(6, frac * 100)}%` }} /></div>
              {cells.length > 0 ? <QuoteGrid cells={cells} syms={syms} phase="cooking" /> : <ul className="result-sk" aria-hidden="true"><li /><li /><li /></ul>}
            </div>
          ) : (
            <>
              <p className="lead">{chosen && chosen !== best ? tx(`用 ${cash(run.amount)} 买${name}，你选了`, `Putting ${cash(run.amount)} into ${name}, you picked`) : tx(`用 ${cash(run.amount)} 买${name}，最值的是`, `Putting ${cash(run.amount)} into ${name}, the best deal is`)}</p>
              {chosen ? (
                <>
                  <div className="result-name" style={issuerVar(chosen.issuer)} key={run.id + chosen.issuer}>
                    <IssuerMark issuer={chosen.issuer} size={44} />
                    <h2>{chosen.issuer}</h2>
                  </div>
                  {worstCell && edge >= 0.01 ? (
                    <div className="win" key={venueKey}>
                      <span className="win-label">{tx("比最差的选择多拿", "More than the worst choice")}</span>
                      <b className="win-num num">+<Count value={edge} fmt={usd} from={0} ms={1200} /></b>
                      <small>{tx(`最差的选择是在 ${cellVenue(worstCell, tx)} 买 ${worstCell.issuer} 版，只到手 ${tokens(worstCell.tokens!)} 枚`, `The worst choice: ${worstCell.issuer} via ${cellVenue(worstCell, tx)}, only ${tokens(worstCell.tokens!)} tokens`)}</small>
                    </div>
                  ) : okCells.length > 1 ? (
                    <div className="win calm"><span className="win-label">{tx("这次每个报价都差不多，选哪个都不亏", "Every quote is close this time; none is a bad pick")}</span></div>
                  ) : null}
                  <p className="result-main">
                    {chosen === best
                      ? tx(`预计到手 ${tokens(bestTokens)} 枚，走 ${bestCell ? cellVenue(bestCell, tx) : "Jupiter"} 成交`, `Expect ${tokens(bestTokens)} tokens via ${bestCell ? cellVenue(bestCell, tx) : "Jupiter"}`)
                      : tx(`预计到手 ${tokens(bestTokens)} 枚，比 ${best?.issuer} 少拿 ${usd(vsBest)}`, `Expect ${tokens(bestTokens)} tokens, ${usd(vsBest)} less than ${best?.issuer}`)}
                  </p>
                  {okCells.length > 1 && <p className="saved">{tx(`替你问了 ${okCells.length} 个报价、核对了 ${Object.keys(syms).length} 个官方合约，你只点了一次。`, `${okCells.length} quotes asked and ${Object.keys(syms).length} official contracts checked, in one click.`)}</p>}
                  {okCells.length > 1 && <QuoteGrid cells={cells} syms={syms} phase="done" best={bestCell?.key} worst={worstCell?.key} />}
                  {ranked && <Reasons symbol={symbol} res={ranked} chosen={chosen} router={chosenRouter} />}
                </>
              ) : (
                <>
                  <h2 className="result-wait">{v?.head}</h2>
                  {v?.sub && <p>{v.sub}</p>}
                </>
              )}
              <div className="result-act">
                {refreshing ? (
                  <button className="primary" disabled>{tx("报价过期了，正在自动刷新…", "Quote expired, refreshing…")}</button>
                ) : blocked && stale && !changed ? (
                  <button className="primary" onClick={manual}>{blocked}</button>
                ) : (
                  canOrder && chosen
                    ? <SlideToBuy label={tx(`向右滑动，模拟买入 ${tokens(bestTokens)} 枚`, `Slide to buy ${tokens(bestTokens)} tokens (simulated)`)} onDone={() => setWallet(true)} />
                    : <button className="primary" disabled>{blocked}</button>
                )}
                <p className="source">
                  {quotedAgo !== null && <>{tx(`报价 ${quotedAgo} 秒前，30 秒一过会自动刷新`, `Quoted ${quotedAgo}s ago; refreshes by itself after 30 seconds`)}<br /></>}
                  {tx("比赛版只做模拟，不连钱包、不花钱；正式版接上钱包，在这里签一次名就按这个推荐成交。", "The contest build only simulates; with a wallet connected, one signature here fills this same pick.")}
                </p>
              </div>
            </>
          )}
        </section>

        {typed !== null && run && run.status !== "failed" && !cooking && !receipt && (
          <section className="card compare">
            <div className="section-heading">
              <h2>{tx("换一家发行机构", "Switch issuer")}</h2>
              {run.source === "live" && <small className="source">{tx("点一家，按它下单", "Pick one to order from it")}</small>}
            </div>
            <div className="pick-list" role="radiogroup" aria-label={tx("选择发行方", "Choose an issuer")}>
              {(run.issuers ?? []).map((st) => {
                const r = ranked?.rows.find((x) => x.issuer === st.issuer);
                const selectable = !!r?.eligible && run.source === "live";
                const isChosen = chosen?.issuer === st.issuer;
                const warn = !!r && !r.eligible && r.reason !== "whitelist";
                return (
                  <label key={st.issuer} className={"pick-row" + (isChosen ? " chosen" : "") + (!selectable ? " off" : "")} style={issuerVar(st.issuer)}>
                    <input type="radio" name="issuer" checked={isChosen} disabled={!selectable} onChange={() => (setPicked(st.issuer), setQuery({ issuer: st.issuer }), setReceipt(null))} />
                    <IssuerMark issuer={st.issuer} size={32} />
                    <span className="who">
                      <span><b>{st.issuer}</b> <small className="num">{findStock(m, symbol).versions.find((x) => x.iss === st.issuer)?.sym}</small></span>
                      <small className={warn ? "warn" : ""}>
                        {st.state === "waiting"
                          ? tx("询价中", "Quoting")
                          : st.state === "failed" && run.source === "live"
                            ? failText(st.why, tx)
                            : r && !r.eligible
                              ? reasonText(r, tx) + (r.reason === "whitelist" ? "" : tx("，不推荐", "; not recommended"))
                              : run.source === "live"
                                ? r?.method === "jupiterz" ? tx("做市商报价，价格锁定", "Market maker, price locked") : tx("链上池子，已算进滑点", "Onchain pools, slippage included")
                                : run.source === "snapshot" ? tx("旧数据估算", "Estimate from old data") : tx("整点报价估算", "Estimate from hourly quotes")}
                      </small>
                      {st.state === "failed" && st.why !== "restricted" && run.source === "live" && (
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
                    <b className="n num">{r ? <><Count value={r.shares} fmt={tokens} from={r.shares * 0.9} />{" " + tx("枚", "tokens")}</> : "—"}</b>
                    <span className={"n tag" + (warn && (r?.lossUsd ?? 0) >= 0.005 ? " warn" : "")}>{r && ranked ? rowTag(r, ranked, tx) : st.state === "failed" && st.why === "restricted" ? tx("本站不比较", "Not compared") : ""}</span>
                  </label>
                );
              })}
            </div>
            <p className="source">
              {tx("有报价不代表你所在的地区和账户能买，各家规定：", "A quote doesn't mean your region or account can buy. Issuer rules: ")}
              {Object.entries(ISSUER_RULES).map(([iss, url], i, all) => (
                <React.Fragment key={iss}>
                  <a className="text-link inline" href={url} target="_blank" rel="noreferrer">{iss}</a>
                  {i < all.length - 1 ? tx("、", ", ") : tx("。", ".")}
                </React.Fragment>
              ))}
            </p>
          </section>
        )}

        {typed !== null && run && run.status === "done" && run.source === "live" && chosen && ranked && !receipt && !cooking && (
          <VsJupiter symbol={symbol} chosen={chosen} res={ranked} />
        )}

        {wallet && chosen && run && ranked && (
          <WalletFlow issuer={chosen.issuer}
            pay={cash(run.amount)} payUnit="USDC" get={tokens(bestTokens)} getUnit={<><TokenIcon mint={chosen.mint} issuer={chosen.issuer} size={18} />{findStock(m, symbol).versions.find((x) => x.iss === chosen.issuer)?.sym ?? symbol}</>}
            venue={bestCell ? cellVenue(bestCell, tx) : "Jupiter"}
            checks={<Reasons symbol={symbol} res={ranked} chosen={chosen} router={chosenRouter} />}
            canSign={signBlock} onCommit={confirm} onClose={showReceipt} />
        )}

        {typed !== null && run && run.status === "done" && (
          <details className="card more">
            <summary>{tx("这笔报价的明细", "Quote details")}</summary>
            <Details run={run} symbol={symbol} />
            {selectedState?.state === "ok" && run.source === "live" && <QuoteEvidence q={selectedState.quote} units={findStock(m, symbol).versions.find((x) => x.mint === chosen?.mint)?.units} />}
          </details>
        )}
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
      <summary>{tx("这一单的换算和费用", "Conversion and fees for this order")}</summary>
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

function Details({ run, symbol }: { run: QuoteRun; symbol: string }) {
  const tx = useTx(), m = useMarket(), en = useContext(Lang), now = useNow();
  const s = findStock(m, symbol);
  return (
    <div className="details-body">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{tx("发行方", "Issuer")}</th>
              <th className="n">{tx("每枚价格", "Price per token")}</th>
              <th className="n">{tx("比参考价", "Vs reference")}</th>
              <th className="n">{tx("马上卖回", "Instant sell-back")}</th>
              <th>{tx("怎么成交", "How it fills")}</th>
              <th>{tx("代币地址", "Token address")}</th>
            </tr>
          </thead>
          <tbody>
            {run.ranked.rows.map((r) => (
              <tr key={r.issuer}>
                <td><IssuerName issuer={r.issuer} /></td>
                <td className="n num">{cash(r.price, 2)}</td>
                <td className={"n num" + ((r.deviation ?? 0) > LIMITS.maxDeviationPct ? " warn" : "")}>{r.deviation == null ? "—" : r.deviation >= 0 ? tx(`贵 ${r.deviation.toFixed(2)}%`, `+${r.deviation.toFixed(2)}%`) : tx(`便宜 ${Math.abs(r.deviation).toFixed(2)}%`, `${r.deviation.toFixed(2)}%`)}</td>
                <td className={"n num" + ((r.roundTripPct ?? 0) > LIMITS.maxRoundTripPct ? " warn" : "")}>{r.roundTripPct == null ? "—" : r.roundTripPct >= 0 ? tx(`亏 ${r.roundTripPct.toFixed(2)}%`, `−${r.roundTripPct.toFixed(2)}%`) : tx(`多 ${Math.abs(r.roundTripPct).toFixed(2)}%`, `+${Math.abs(r.roundTripPct).toFixed(2)}%`)}</td>
                <td>{r.reason === "whitelist" ? tx("要开户，本站不比较", "Needs an account; not compared") : r.method ? `${routeName(r.method, tx)} / ${routeName(String((r.raw as any)?.sell?.router ?? ""), tx)}` : tx("整点估算", "Hourly estimate")}</td>
                <td>
                  <a href={"https://solscan.io/token/" + r.mint} target="_blank" rel="noreferrer">
                    {r.mint.slice(0, 4)}…{r.mint.slice(-4)} <ExternalLink size={12} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="source">
        {s.ref
          ? s.refSource === "perps"
            ? tx(`参考价 ${cash(s.ref, 2)}，取 ${s.refVenues.join("、")} 永续合约的成交均价（来自 CoinGecko，${ago(m.asOf, en, now)}）。`, `Reference ${cash(s.ref, 2)}: the volume-weighted price of ${s.refVenues.join(", ")} perpetuals, via CoinGecko (${ago(m.asOf, en, now)}).`)
            : tx(`参考价 ${cash(s.ref, 2)}，取 CoinGecko 上这只股票各代币的综合价（${ago(m.asOf, en, now)}）。`, `Reference ${cash(s.ref, 2)}: CoinGecko's composite price across this stock's tokens (${ago(m.asOf, en, now)}).`)
          : tx("暂时没有参考价，所以不推荐任何一家。", "No reference price right now, so nothing is recommended.")}
        {tx("“马上卖回”是买完立刻卖掉能拿回多少，两次报价各问一遍，不是成交结果。手续费已算在到手数量里；网络费要连了钱包才知道。代币不是股票本身，持有人权利和地区限制以发行方说明为准。", " Instant sell-back is what you'd get selling right after buying, from two separate quotes, not a fill. Fees are already in the token amount; network fees are known only with a wallet. A token is not the share itself; holder rights and regional limits follow each issuer's terms.")}
      </p>
      <details>
        <summary>{tx("看 Jupiter 原始返回", "Show raw Jupiter responses")}</summary>
        <pre>{JSON.stringify(run.ranked.rows.map((r) => ({ issuer: r.issuer, ...(r.raw as object) })), null, 2)}</pre>
      </details>
      <PoolTable stock={s} />
    </div>
  );
}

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
    [receipt, setReceipt] = useState<null | { tokens: number; usd: number; issuer: string }>(null),
    [wallet, setWallet] = useState(false);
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
      </aside>
      <div className="trade-content">
        <section className={"card order" + (receipt ? " receipt" : "")} aria-live="polite">
          {receipt ? (
            <>
              <span className="receipt-check" aria-hidden="true"><Check size={30} /></span>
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
              ) : canSell && state.k === "ok" ? (
                <SlideToBuy label={tx(`向右滑动，模拟卖出 ${tokens(state.tokens)} 枚`, `Slide to sell ${tokens(state.tokens)} tokens (simulated)`)} onDone={() => setWallet(true)} />
              ) : (
                <button className="primary full" disabled>{tx("正在询价…", "Getting a quote…")}</button>
              )}
              {wallet && state.k === "ok" && (
                <WalletFlow issuer={h.issuer}
                  pay={tokens(state.tokens)} payUnit={<><TokenIcon mint={h.mint} issuer={h.issuer} size={18} />{findStock(m, symbol).versions.find((x) => x.mint === h.mint)?.sym ?? symbol}</>}
                  get={cash(state.usd, 2)} getUnit="USDC" venue="Jupiter"
                  canSign={() => {
                    if (!canSell || state.k !== "ok" || Date.now() - state.at >= QUOTE_TTL) return tx("卖出报价已经过期。关掉这个窗口，重新询价后再滑一次。", "The sell quote has expired. Close this, ask again, then slide again.");
                    try { if (assertUnitsTradable(h.units!) !== h.multiplier) return tx("这个代币的数量换算刚变过，重新询价后再卖。", "This token's unit conversion just changed; ask again first."); } catch { return tx("数量换算信息过期，暂不能卖出。", "Quantity conversion is out of date; selling is off."); }
                    return null;
                  }}
                  onCommit={() => {
                    if (state.k !== "ok") return;
                    reduceHolding(h.id, state.tokens / (h.multiplier ?? 1));
                    setReceipt({ tokens: state.tokens, usd: state.usd, issuer: h.issuer });
                    setText("");
                  }}
                  onClose={() => setWallet(false)} />
              )}
              <p className="source">{tx("模拟交易：不会连接钱包，也不会动用任何资金。", "Simulated: no wallet is connected and no funds move.")}</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * Why not just buy on Jupiter: Jupiter swaps USDC into whichever token you pick, and its search returns many tokens
 * with the same ticker. We decide which token (real ones only, best issuer, checked price); Jupiter still fills the order.
 */
function VsJupiter({ symbol, chosen, res }: { symbol: string; chosen: Ranked; res: NonNullable<QuoteRun["ranked"]> }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, symbol);
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const name = en ? s.en : s.cn;
  const worst = res.worst && res.worst !== chosen && res.worst.shares < chosen.shares ? res.worst : null;
  const edge = worst ? (chosen.shares - worst.shares) * (chosen.reference ?? chosen.price) : 0;
  const real = look ? look.items.filter((x) => x.official).length : s.versions.length;
  const issuerOf = (mint: string) => s.versions.find((v) => v.mint === mint)?.iss ?? "";
  return (
    <section className="card vs-jup">
      <h2>{tx("为什么不直接去 Jupiter 买", "Why not just buy on Jupiter")}</h2>
      <div className="vs-cols">
        <div className="vs-col">
          <p className="vs-label">{tx(`在 Jupiter 搜「${s.tic}」`, `Search "${s.tic}" on Jupiter`)}</p>
          {look ? (
            <>
              <ul className="vs-grid" aria-label={tx(`${look.items.length} 个同名代币，${real} 个正版`, `${look.items.length} tokens named ${s.tic}, ${real} real`)}>
                {look.items.map((x, i) => (
                  <li key={x.id} className={x.official ? "real" : "fake"} style={{ ...(x.official ? issuerVar(issuerOf(x.id)) : {}), ["--i" as string]: i }}>
                    {x.official ? <TokenIcon mint={x.id} issuer={issuerOf(x.id)} size={22} /> : <span aria-hidden="true">?</span>}
                  </li>
                ))}
              </ul>
              <p>{tx(`搜出 ${look.items.length} 个同名代币，只有 ${real} 个是正版，其余 ${look.items.length - real} 个与${name}无关。Jupiter 只负责把 USDC 换成你点中的那一个，点哪个、哪家给得多，要你自己判断。`, `${look.items.length} tokens come up under that name; only ${real} are real and the other ${look.items.length - real} have nothing to do with ${name}. Jupiter swaps into whichever one you click; which one, and who gives the most, is up to you.`)}</p>
            </>
          ) : (
            <p>{tx(`同一个代码下混着冒名的代币，正版的几家价格还不一样。Jupiter 只负责把 USDC 换成你点中的那一个。`, `Lookalikes share the ticker and the real versions price differently. Jupiter swaps into whichever one you click.`)}</p>
          )}
        </div>
        <div className="vs-col here" style={issuerVar(chosen.issuer)}>
          <p className="vs-label">{tx("在这里", "Here")}</p>
          <p className="vs-pick"><IssuerMark issuer={chosen.issuer} size={28} />{tx(`直接给你 ${chosen.issuer}`, `We hand you ${chosen.issuer}`)}</p>
          <ul className="vs-list">
            <li>{tx(`只比 ${s.versions.length} 个正版合约，冒名的不出现`, `Only the ${s.versions.length} official contracts; lookalikes never show`)}</li>
            <li>{worst && edge >= 0.01 ? tx(`比 ${worst.issuer} 多拿 ${usd(edge)}`, `${usd(edge)} more than ${worst.issuer}`) : tx(`同时问了每一家，挑到手最多的`, `Every issuer asked at once; the most tokens wins`)}</li>
            <li>{tx(`报价对过${name}的真实股价，也算好了卖回去要亏多少`, `Checked against ${name}'s real share price, with the sell-back cost worked out`)}</li>
          </ul>
        </div>
      </div>
      <p className="source">{tx("成交仍然走 Jupiter：我们决定买哪一个，Jupiter 负责把单子成交，就像券商背后接着交易所。", "Orders still fill through Jupiter: we decide which token to buy, Jupiter executes, like a broker routing to an exchange.")}</p>
    </section>
  );
}

/** Before anything is asked: what will be compared for this stock, and one clear button. */
function Idle({ symbol, typed, onStart }: { symbol: string; typed: number | null; onStart: () => void }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, symbol);
  const open = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const pools = open.reduce((a, v) => a + (v.pools ?? []).filter((p) => p.jup).slice(0, 4).length, 0);
  return (
    <div className="idle">
      <p className="lead">{tx(`买${en ? " " : ""}${en ? s.en : s.cn}`, `Buying ${s.en}`)}</p>
      <h2>{typed === null ? tx("填一个金额，我们替你问遍每一家", "Enter an amount and we'll ask everyone") : tx(`准备好了：用 ${cash(typed)} 买`, `Ready: ${cash(typed)} into ${s.tic}`)}</h2>
      <p>{tx(`会同时问 ${open.length} 个正版版本、${pools} 个 Solana 池子和 Jupiter 的做市商，挑出到手最多的那一个。`, `We'll ask ${open.length} official versions, ${pools} Solana pools and Jupiter's market makers at once, and pick the one that gives you the most.`)}</p>
      <ul className="idle-list">
        {open.map((v) => (
          <li key={v.mint} style={issuerVar(v.iss)}>
            <TokenIcon mint={v.mint} issuer={v.iss} size={26} />
            <span><b className="num">{v.sym}</b><small>{v.iss}</small></span>
            <span className="venues">{(v.pools ?? []).length ? (v.pools ?? []).slice(0, 4).map((p) => <i key={p.dex}>{p.name}</i>) : <i className="mm">{tx("Jupiter 做市商", "Jupiter market makers")}</i>}</span>
          </li>
        ))}
      </ul>
      <button className="primary big" disabled={typed === null} onClick={onStart}>{typed === null ? tx("先在左边填金额", "Enter an amount first") : tx(`开始比价`, `Compare now`)}</button>
    </div>
  );
}

/** First step of the trade page: pick a stock. Each tile shows its deepest Solana token's price and last day. */
function StockPicker() {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  return (
    <section className="picker">
      <h1>{tx("想买哪只股票？", "Which stock?")}</h1>
      <p>{tx("选一只，再填金额。我们会替你问遍它在 Solana 上的每个正版和每个池子。", "Pick one, then an amount. We'll ask every official version and every Solana pool for you.")}</p>
      <div className="picker-grid">
        {m.stocks.map((s) => {
          const v = [...s.versions].filter((x) => x.px && x.px > 0).sort((a, b) => Number(!!b.spark) - Number(!!a.spark) || (b.vol24 ?? 0) - (a.vol24 ?? 0))[0];
          const open = s.versions.filter((x) => !RESTRICTED.has(x.iss));
          const pools = open.reduce((a, x) => a + (x.pools ?? []).reduce((b, p) => b + p.pools, 0), 0);
          return (
            <button key={s.tic} className="pick-tile" onClick={() => go("/trade", { symbol: s.tic })}>
              <span className="pt-top"><StockMark tic={s.tic} size={34} /><span><b className="num">{s.tic}</b><small>{en ? s.en : s.cn}</small></span></span>
              <span className="pt-mid"><b className="num">{v?.px ? cash(v.px, 2) : "—"}</b><Delta v={v?.chg24} /></span>
              <Spark data={v?.spark} w={150} h={34} />
              <small className="pt-foot">{tx(`${open.length} 个正版 · ${pools} 个池子`, `${open.length} versions · ${pools} pools`)}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
