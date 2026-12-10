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
    label: tx("认准正版", "The real ones"),
    value: open.map((v) => v.sym).join(tx("、", ", ")),
    note: look && look.fakes > 0
      ? tx(`在 Jupiter 搜「${s.tic}」，前 ${look.shown} 个结果里有 ${look.fakes} 个是同名冒牌币。本站只认这 ${open.length} 个合约地址。`,
          `Search "${s.tic}" on Jupiter and ${look.fakes} of the top ${look.shown} results are lookalikes. We only list these ${open.length} contract addresses.`)
      : tx(`本站只认这 ${open.length} 个机构发行的合约地址。`, `We only list these ${open.length} issuer contract addresses.`),
    state: "ok",
  });

  if (!res || !res.rows.length) {
    rows.push({ key: "where", label: tx("挑最值的", "Best deal"), value: "—", state: res ? "none" : "wait" });
  } else if (!res.best) {
    rows.push({ key: "where", label: tx("挑最值的", "Best deal"), value: tx("这次没有一家值得推荐", "None worth recommending this time"), state: "warn" });
  } else {
    const best = res.best;
    const cost = res.costUsd ?? 0;
    rows.push({
      key: "where",
      label: tx("挑最值的", "Best deal"),
      value: tx(`${best.issuer}，到手 ${tokens(best.shares)} 枚`, `${best.issuer}, ${tokens(best.shares)} tokens`),
      note: res.close
        ? tx(`几家相差不到 ${usd(Math.max(0.01, cost))}，选哪家都行。`, `They're within ${usd(Math.max(0.01, cost))} of each other. Any is fine.`)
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
      ? tx(`${venue}现价 ${cash(sp.px, 2)}，实时。`, `${venue} price now ${cash(sp.px, 2)}.`)
      : sp.kind === "hourly"
        ? tx(`${venue} ${clock} 的价格 ${cash(sp.px, 2)}，不是此刻的。`, `${venue} price at ${clock}: ${cash(sp.px, 2)}, not this moment.`)
        : tx(`美股休市中，${venue}上个收盘价 ${cash(sp.px, 2)}（${stamp(sp.at, en)}）。休市时链上价格会先反映新消息，差一些是常事。`, `US market closed. Last ${venue} close ${cash(sp.px, 2)} (${stamp(sp.at, en)}). Onchain prices move with news while the market is shut.`);
    rows.push({
      key: "price",
      label: tx("价格公道", "Fair price"),
      value: dev == null ? "—" : sp.kind === "close"
        ? dev >= 0 ? tx(`比收盘价高 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above the close`) : tx(`比收盘价低 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below the close`)
        : dev >= 0 ? tx(`比正股贵 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above the stock`) : tx(`比正股便宜 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below the stock`),
      note: dev == null ? undefined : <>{where}{dev >= limit && sp.kind !== "close" ? tx("贵得多，不急的话可以等等再买。", " That's a lot; if it can wait, wait.") : ""}</>,
      state: !res ? "wait" : dev == null ? "none" : dev >= limit ? "warn" : "ok",
    });
  } else {
  const dev = pick?.deviation ?? null;
  rows.push({
    key: "price",
    label: tx("价格公道", "Fair price"),
    value: dev == null ? "—" : dev >= 0 ? tx(`比参考价贵 ${dev.toFixed(2)}%`, `${dev.toFixed(2)}% above reference`) : tx(`比参考价便宜 ${Math.abs(dev).toFixed(2)}%`, `${Math.abs(dev).toFixed(2)}% below reference`),
    note: dev == null ? undefined : dev >= WARN_PCT ? tx("比平常贵，不急的话可以等等再买。", "Pricier than usual. If it can wait, wait.") : tx("在正常范围内。", "Within the normal range."),
    state: !res ? "wait" : dev == null ? "none" : dev >= WARN_PCT ? "warn" : "ok",
  });

  }

  const rt = pick?.roundTripPct ?? null;
  rows.push({
    key: "exit",
    label: tx("卖得出去", "Easy to sell"),
    value: rt == null ? "—" : rt >= 0 ? tx(`马上卖掉约亏 ${rt.toFixed(2)}%`, `Selling right away costs about ${rt.toFixed(2)}%`) : tx("马上卖掉基本不亏", "Selling right away costs about nothing"),
    note: rt == null ? undefined : rt > WARN_PCT ? tx("来回成本偏高，买了不好脱手。", "A high round-trip cost; hard to get out.") : tx("这是买进再卖出的来回成本。", "That's the cost of buying and selling back."),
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
