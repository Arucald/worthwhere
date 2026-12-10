import React from "react";
import { AlertTriangle, Check, Loader2, Minus } from "lucide-react";
import { RESTRICTED, type Ranked, type rankQuotes } from "../../../packages/quotes/src/index";
import { useContext } from "react";
import { Lang, useTx, usd, tokens, cash, stamp } from "./core";
import { useStockPrice, venueName } from "./stockPrice";
import { useMarket, findStock } from "./marketData";
import { useLookalikes } from "./lookalikes";

type Result = ReturnType<typeof rankQuotes>;
type State = "ok" | "warn" | "wait" | "none";
type Row = { key: string; label: string; value: React.ReactNode; note?: React.ReactNode; state: State };

/** Above this, the price premium or the sell-back cost is shown as a warning. */
const WARN_PCT = 1;

/**
 * The four things a first-time buyer needs to know before buying a stock token:
 * is it the real one, where to buy, is the price fair, can I sell it back.
 * `shown` reveals the rows one by one; rows past it show as still being checked.
 */
export function Checklist({ symbol, res, chosen, shown = 4, compact = false }: {
  symbol: string;
  res: Result | null;
  chosen?: Ranked | null;
  shown?: number;
  compact?: boolean;
}) {
  const tx = useTx(), m = useMarket(), en = useContext(Lang);
  const s = findStock(m, symbol);
  const sp = useStockPrice(s);
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const open = s.versions.filter((v) => !RESTRICTED.has(v.iss));
  const pick = chosen ?? res?.best ?? null;
  const rows: Row[] = [];

  rows.push({
    key: "real",
    label: tx("认准正版", "Real tokens"),
    value: open.map((v) => v.sym).join(tx("、", ", ")),
    note: look && look.fakes > 0
      ? tx(`官方合约，已逐一核对。Jupiter 上另有 ${look.fakes} 个同名代币，与发行方无关。`, `Official contracts, each verified. Jupiter also lists ${look.fakes} unrelated namesakes.`)
      : tx("官方合约，已逐一核对。", "Official contracts, each verified."),
    state: "ok",
  });

  if (!res || !res.rows.length) {
    rows.push({ key: "where", label: tx("去哪家买", "Where to buy"), value: "—", state: res ? "none" : "wait" });
  } else if (!res.best) {
    rows.push({ key: "where", label: tx("去哪家买", "Where to buy"), value: tx("这次没有一家值得推荐", "None worth recommending this time"), state: "warn" });
  } else {
    const best = res.best;
    const cost = res.costUsd ?? 0;
    rows.push({
      key: "where",
      label: tx("去哪家买", "Where to buy"),
      value: tx(`${best.issuer}，到手 ${tokens(best.shares)} 枚`, `${best.issuer}, ${tokens(best.shares)} shares`),
      note: res.close
        ? tx(`各家差不到 ${usd(Math.max(0.01, cost))}，选哪家都行。`, `Less than ${usd(Math.max(0.01, cost))} apart. Any is fine.`)
        : res.second && res.worst && res.worst !== res.second && cost >= 0.005
          ? tx(`比第二名 ${res.second.issuer} 多拿 ${usd(res.gapUsd ?? 0)}，比最差的 ${res.worst.issuer} 多拿 ${usd(cost)}。`, `${usd(res.gapUsd ?? 0)} more than ${res.second.issuer}, ${usd(cost)} more than ${res.worst.issuer}.`)
          : res.worst && cost >= 0.005
          ? tx(`比 ${res.worst.issuer} 多拿 ${usd(cost)}。`, `${usd(cost)} more than ${res.worst.issuer}.`)
          : res.second
            ? tx(`比第二名多拿 ${usd(res.gapUsd ?? 0)}。`, `${usd(res.gapUsd ?? 0)} more than the runner-up.`)
            : tx("只有这一家能比。", "The only one to compare."),
      state: "ok",
    });
  }

  if (sp) {
    const venue = venueName(sp.venue, en);
    const dev = pick ? (pick.price / sp.px - 1) * 100 : null;
    const limit = sp.kind === "close" ? 3 : WARN_PCT;
    const clock = new Date(sp.at).toLocaleTimeString(en ? "en-US" : "zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
    const where = sp.kind === "live"
      ? tx(`${venue}实时价 ${cash(sp.px, 2)}`, `${venue} live price ${cash(sp.px, 2)}`)
      : sp.kind === "hourly"
        ? tx(`${venue} ${clock} 的价格 ${cash(sp.px, 2)}`, `${venue} price at ${clock}: ${cash(sp.px, 2)}`)
        : tx(`美股休市，对照${venue} ${stamp(sp.at, en)}收盘价 ${cash(sp.px, 2)}。`, `US market closed; against the ${venue} close of ${cash(sp.px, 2)}, ${stamp(sp.at, en)}.`);
    rows.push({
      key: "price",
      label: tx("现在贵不贵", "Pricey now?"),
      value: dev == null ? "—" : sp.kind === "close"
        ? dev >= 0 ? tx(`比收盘价高 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above the close`) : tx(`比收盘价低 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below the close`)
        : dev >= 0 ? tx(`比正股贵 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above the stock`) : tx(`比正股便宜 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below the stock`),
      note: dev == null ? undefined : <>{where}{dev >= limit && sp.kind !== "close" ? tx("；偏贵，可以换一家或分批买", "; on the high side, consider another issuer or buying in parts") : ""}</>,
      state: !res ? "wait" : dev == null ? "none" : dev >= limit ? "warn" : "ok",
    });
  } else {
  const dev = pick?.deviation ?? null;
  rows.push({
    key: "price",
    label: tx("现在贵不贵", "Pricey now?"),
    value: dev == null ? "—" : dev >= 0 ? tx(`比参考价贵 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above reference`) : tx(`比参考价便宜 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below reference`),
    note: dev == null ? undefined : dev >= WARN_PCT ? tx("偏贵，可以换一家或分批买。", "On the high side. Consider another issuer or buying in parts.") : tx("在正常范围内。", "Within the normal range."),
    state: !res ? "wait" : dev == null ? "none" : dev >= WARN_PCT ? "warn" : "ok",
  });

  }

  const rt = pick?.roundTripPct ?? null;
  rows.push({
    key: "exit",
    label: tx("卖不卖得掉", "Can you get out"),
    value: rt == null ? "—" : rt >= 0 ? tx(`立刻卖回少 ${rt.toFixed(2)}%`, `Instant sell-back: −${rt.toFixed(2)}%`) : tx("立刻卖回几乎不亏", "Instant sell-back costs almost nothing"),
    note: rt == null ? undefined : rt > WARN_PCT ? tx("卖回损耗偏高，不推荐。", "High sell-back cost. Not recommended.") : tx("买入后立刻卖回的损耗。", "The cost of selling straight back."),
    state: !res ? "wait" : rt == null ? "none" : rt > WARN_PCT ? "warn" : "ok",
  });

  return (
    <ol className={"checks" + (compact ? " compact" : "")}>
      {rows.map((r, i) => {
        const st: State = i >= shown ? "wait" : r.state;
        return (
          <li key={r.key} className={"check " + st}>
            <span className="check-icon" aria-hidden="true">
              {st === "ok" ? <Check size={14} strokeWidth={3} /> : st === "warn" ? <AlertTriangle size={14} /> : st === "wait" ? <Loader2 size={14} className="spin" /> : <Minus size={14} />}
            </span>
            <span className="check-label">{r.label}</span>
            <span className="check-body">
              <b>{st === "wait" ? tx("正在核对…", "Checking…") : r.value}</b>
              {st !== "wait" && r.note && <small>{r.note}</small>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Reveals 0 → 4 rows one after another once `ready` turns true for a new `id`. */
export function useReveal(id: string | undefined, ready: boolean, loadingShown = 1, instant = false) {
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (!ready) { setN(loadingShown); return; }
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || instant) { setN(4); return; }
    setN(loadingShown);
    const timers = [1, 2, 3, 4].filter((k) => k > loadingShown).map((k, i) => setTimeout(() => setN(k), 260 * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [id, ready]);
  return n;
}

/**
 * The reasons under the trade page's pick, as one plain list (design: three to five short lines, the warning last in orange).
 * Same facts as the four checks: real contract, how it fills, price against the stock, sell-back cost.
 */
export function Reasons({ symbol, res, chosen, router }: { symbol: string; res: Result; chosen: Ranked; router: string }) {
  const tx = useTx(), m = useMarket(), en = useContext(Lang);
  const s = findStock(m, symbol);
  const sp = useStockPrice(s);
  const look = useLookalikes(s.tic, s.versions.map((v) => v.mint));
  const sym = s.versions.find((v) => v.iss === chosen.issuer)?.sym ?? "";
  const lines: { text: string; warn?: boolean }[] = [];
  lines.push({ text: look && look.fakes > 0
    ? tx(`${sym} 是 ${chosen.issuer} 的官方合约；Jupiter 上另有 ${look.fakes} 个同名代币，本站不收录`, `${sym} is ${chosen.issuer}'s official contract; ${look.fakes} namesakes on Jupiter are not listed`)
    : tx(`${sym} 是 ${chosen.issuer} 的官方合约`, `${sym} is ${chosen.issuer}'s official contract`) });
  if (router) lines.push({ text: router === "jupiterz" ? tx("做市商直接报价，成交价锁定，没有滑点", "A market maker quotes directly; the price is locked") : tx("链上池子成交，报价已经算上这个金额的滑点", "Fills from onchain pools; the quote already includes slippage for this amount") });
  if (sp) {
    const dev = (chosen.price / sp.px - 1) * 100;
    const venue = venueName(sp.venue, en);
    const what = sp.kind === "close" ? tx(`${venue}上个收盘价`, `the last ${venue} close`) : sp.kind === "live" ? tx(`${venue}实时价`, `the live ${venue} price`) : tx(`${venue}正股价`, `the ${venue} price`);
    const limit = sp.kind === "close" ? 3 : WARN_PCT;
    lines.push({ text: (dev >= 0 ? tx(`比${what}贵 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above ${what}`) : tx(`比${what}便宜 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below ${what}`))
      + (dev >= limit ? tx("，偏贵，可以换一家或分批买", "; on the high side") : tx("，在正常范围内", ", within the normal range")), warn: dev >= limit });
  } else if (chosen.deviation != null) {
    lines.push({ text: chosen.deviation >= 0 ? tx(`比参考价贵 ${chosen.deviation.toFixed(2)}%`, `${chosen.deviation.toFixed(2)}% above reference`) : tx(`比参考价便宜 ${Math.abs(chosen.deviation).toFixed(2)}%`, `${Math.abs(chosen.deviation).toFixed(2)}% below reference`) });
  }
  if (chosen.roundTripPct != null) lines.push({ text: chosen.roundTripPct >= 0 ? tx(`买完立刻卖回，少拿 ${chosen.roundTripPct.toFixed(2)}%`, `Selling straight back costs ${chosen.roundTripPct.toFixed(2)}%`) : tx("买完立刻卖回，几乎不亏", "Selling straight back costs almost nothing") });
  const avoid = !res.close && res.worst && res.worst !== chosen && (res.worst.lossUsd ?? 0) >= 0.005 ? res.worst : null;
  if (avoid) lines.push({ warn: true, text: avoid.reason === "exit-loss"
    ? tx(`别选 ${avoid.issuer}：少拿 ${usd(avoid.lossUsd ?? 0)}，卖回去还要亏 ${avoid.roundTripPct!.toFixed(2)}%`, `Avoid ${avoid.issuer}: ${usd(avoid.lossUsd ?? 0)} less, and selling back loses ${avoid.roundTripPct!.toFixed(2)}%`)
    : tx(`别选 ${avoid.issuer}：少拿 ${usd(avoid.lossUsd ?? 0)}`, `Avoid ${avoid.issuer}: ${usd(avoid.lossUsd ?? 0)} less`) });
  return <ul className="result-why">{lines.map((l, i) => <li key={i} className={l.warn ? "warn" : ""}>{l.text}</li>)}</ul>;
}
