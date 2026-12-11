import React, { useContext } from "react";
import { ChevronDown } from "lucide-react";
import { Lang, useTx, StockMark } from "./core";
import { useMarket, findStock } from "./marketData";

/** The stock picker from the component sheet: round mark, ticker and name, issuer count, chevron. A native select sits on top for keyboard and touch. */
export function StockPicker({ value, onChange, compact = false }: { value: string; onChange: (tic: string) => void; compact?: boolean }) {
  const tx = useTx(), en = useContext(Lang), m = useMarket();
  const s = findStock(m, value);
  const n = s.versions.length;
  return (
    <label className={"stock-pick" + (compact ? " compact" : "")}>
      <StockMark tic={s.tic} size={compact ? 28 : 36} />
      <span className="stock-pick-text">
        <span><b className="num">{s.tic}</b> {en ? s.en : s.cn}</span>
        {!compact && <small>{tx(`Solana 上 ${n} 家发行`, `${n} issuers on Solana`)}</small>}
      </span>
      <ChevronDown size={16} aria-hidden="true" />
      <select aria-label={tx("股票", "Stock")} value={value} onChange={(e) => onChange(e.target.value)}>
        {m.stocks.map((x) => (
          <option key={x.tic} value={x.tic}>{x.tic} · {en ? x.en : x.cn}</option>
        ))}
      </select>
    </label>
  );
}

/** The quiet amount picker from the component sheet. */
export function AmountPicker({ value, onChange, options = [1000, 10000, 50000] }: { value: number; onChange: (n: number) => void; options?: number[] }) {
  const tx = useTx();
  return (
    <div className="seg quiet" role="radiogroup" aria-label={tx("金额", "Amount")}>
      {options.map((n) => (
        <button key={n} role="radio" aria-checked={n === value} className="num" onClick={() => onChange(n)}>{`$${n / 1000}K`}</button>
      ))}
    </div>
  );
}
