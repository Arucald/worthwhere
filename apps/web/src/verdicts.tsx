import { useContext } from "react";
import { LIMITS, type Ranked, type rankQuotes } from "../../../packages/quotes/src/index";
import { Lang, sp, useTx, usd, ago, stamp, useNow } from "./core";
import { useMarket } from "./marketData";
import type { FailReason, QuoteRun } from "./live";

type Tx = (z: string, e: string) => string;
type Result = ReturnType<typeof rankQuotes>;

/** Short reason shown under an issuer that returned no quote. */
export function failText(why: FailReason, tx: Tx) {
  switch (why) {
    case "timeout": return tx("5 秒内没回话，先跳过", "No answer in 5 seconds, skipped");
    case "no-route": return tx("这个金额买不到", "Can't fill this amount");
    case "no-quote": return tx("这次没给报价", "No quote this time");
    case "limited": return tx("问得太频繁，等几秒再试", "Too many requests. Try again in a few seconds");
    case "units-transition": return tx("数量系数正在调整，稍后再试", "Its quantity multiplier is changing. Try again shortly");
    case "units": return tx("数量换算信息过期，先不比", "Quantity data is out of date, not compared");
    case "restricted": return tx("要开户、进白名单才能买", "Needs an account and whitelist");
    default: return tx("没连上 Jupiter", "Couldn't reach Jupiter");
  }
}

/** Why an issuer is shown but not recommended, in a few words. */
export function reasonText(r: Ranked, tx: Tx) {
  switch (r.reason) {
    case "whitelist": return tx("要开户、进白名单才能买", "Needs an account and whitelist");
    case "exit-loss": return tx(`卖回去要亏 ${r.roundTripPct!.toFixed(2)}%`, `Selling back loses ${r.roundTripPct!.toFixed(2)}%`);
    case "no-exit": return tx("现在卖不回来", "Can't sell back right now");
    case "deviation": return r.deviation! > 0
      ? tx(`比参考价贵 ${r.deviation!.toFixed(1)}%`, `${r.deviation!.toFixed(1)}% above reference`)
      : tx(`比参考价低 ${Math.abs(r.deviation!).toFixed(1)}%，报价可疑`, `${Math.abs(r.deviation!).toFixed(1)}% below reference; suspicious`);
    case "no-reference": return tx("暂时没有参考价", "No reference price");
    default: return "";
  }
}

/**
 * The comparison's conclusion: a headline and an optional second line.
 * Always about the issuers asked here, never the whole market.
 */
export function verdict(r: Result, tx: Tx): { head: string; sub: string } {
  if (!r.best)
    return r.rows.length
      ? { head: tx("这次没有一家值得推荐。", "None of them is worth recommending this time."), sub: firstReason(r, tx) }
      : { head: tx("这次没拿到能比的报价。", "No quotes to compare this time."), sub: "" };
  const best = r.best.issuer;
  if (r.close) return { head: tx(`几家差不到 ${usd(Math.max(0.01, r.costUsd ?? 0))}，选哪家都行。`, `They're within ${usd(Math.max(0.01, r.costUsd ?? 0))} of each other. Any of them is fine.`), sub: "" };
  if (!r.worst) return { head: tx(`只有 ${best} 能比，没有别家可比。`, `Only ${best} can be compared.`), sub: "" };
  const big = (r.costUsd ?? 0) >= (r.best.amount * LIMITS.closePct) / 100;
  const w = r.worst;
  const sub = !w.eligible && w.reason
    ? w.reason === "exit-loss"
      ? tx(`${w.issuer} 不光给得少，卖回去还要再亏 ${w.roundTripPct!.toFixed(2)}%。`, `${w.issuer} gives you less, and selling back loses another ${w.roundTripPct!.toFixed(2)}%.`)
      : tx(`${w.issuer}：${reasonText(w, tx)}。`, `${w.issuer}: ${reasonText(w, tx)}.`)
    : "";
  if (big) return { head: tx(`去 ${best}。选错一家，少拿 ${usd(r.costUsd!)}。`, `Go with ${best}. Pick wrong and you get ${usd(r.costUsd!)} less.`), sub };
  return { head: tx(`去 ${best}。`, `Go with ${best}.`), sub: sub || firstReason(r, tx) };
}
function firstReason(r: Result, tx: Tx) {
  const x = r.rows.find((q) => !q.eligible && q.reason && q.reason !== "whitelist");
  return x ? tx(`${x.issuer} 不推荐：${reasonText(x, tx)}。`, `${x.issuer} is not recommended: ${reasonText(x, tx)}.`) : "";
}

/** The tag on the right of an issuer row: most / how much less / not recommended. */
export function rowTag(r: Ranked, res: Result, tx: Tx) {
  if (r.reason === "whitelist") return tx("本站不比较", "Not compared");
  if (r === res.best) return tx("到手最多", "Most tokens");
  if (!r.eligible && (r.lossUsd ?? 0) < 0.005) return tx("不推荐", "Not recommended");
  return tx(`少拿 ${usd(r.lossUsd ?? 0)}`, `${usd(r.lossUsd ?? 0)} less`);
}

/** One line that says where the trade page's numbers came from and how old they are. */
export function SourceLine({ run }: { run: QuoteRun | null }) {
  const tx = useTx(), en = useContext(Lang), now = useNow();
  const m = useMarket();
  if (!run) return null;
  if (run.cause === "units-transition" || (run.status === "failed" && run.cause))
    return <small className="source warn">{failText(run.cause, tx)}</small>;
  if (run.source === "live")
    return <small className="source">{tx(`Jupiter 实时报价，${ago(run.at, en, now)}`, `Live from Jupiter, ${ago(run.at, en, now)}`)}</small>;
  return (
    <small className="source warn">
      {run.source === "snapshot"
        ? tx(`没拿到实时报价，下面是 ${sp(stamp(m.quotesAsOf, en))}的旧数据，只能看，不能下单`, `No live quotes. Showing data from ${stamp(m.quotesAsOf, en)}; view only`)
        : run.cause === "units"
          ? tx(`数量换算信息过期，下面是 ${sp(ago(m.quotesAsOf, en, now))}的报价，先不能下单`, `Quantity data is out of date. Showing quotes from ${ago(m.quotesAsOf, en, now)}; ordering is off`)
          : tx(`暂时连不上 Jupiter，下面是 ${sp(ago(m.quotesAsOf, en, now))}的报价，先不能下单`, `Can't reach Jupiter. Showing quotes from ${ago(m.quotesAsOf, en, now)}; ordering is off`)}
    </small>
  );
}
