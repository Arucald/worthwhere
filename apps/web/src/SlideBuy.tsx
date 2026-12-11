import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronsRight, Loader2, Wallet } from "lucide-react";
import { useTx, Dialog, TokenIcon, issuerVar, cash, tokens } from "./core";

/**
 * Slide to buy. Dragging the knob past 88% of the track fires `onDone`; letting go earlier springs it back.
 * Keyboard and assistive tech use it as a plain button (Enter or Space fires `onDone`).
 */
export function SlideToBuy({ label, disabled, onDone }: { label: string; disabled?: boolean; onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [drag, setDrag] = useState<{ start: number; max: number } | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => { if (disabled) { setX(0); setDone(false); } }, [disabled]);
  const finish = () => { setDone(true); onDone(); setTimeout(() => { setX(0); setDone(false); }, 900); };
  const down = (e: React.PointerEvent) => {
    if (disabled || done || !track.current) return;
    const max = track.current.clientWidth - 56;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ start: e.clientX - x, max });
  };
  const move = (e: React.PointerEvent) => { if (drag) setX(Math.max(0, Math.min(drag.max, e.clientX - drag.start))); };
  const up = () => {
    if (!drag) return;
    if (x >= drag.max * 0.88) { setX(drag.max); finish(); } else setX(0);
    setDrag(null);
  };
  const pct = drag ? x / Math.max(1, drag.max) : done ? 1 : 0;
  return (
    <div ref={track} className={"slide-buy" + (disabled ? " off" : "") + (drag ? " dragging" : "") + (done ? " done" : "")} style={{ ["--p" as string]: pct }}>
      <span className="slide-fill" style={{ width: x + 56 }} aria-hidden="true" />
      <span className="slide-label" aria-hidden="true">{label}</span>
      <button className="slide-knob" style={{ transform: `translateX(${x}px)` }} disabled={disabled}
        aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (setX(0), setDrag(null))}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!disabled) finish(); } }}>
        {done ? <Check size={22} /> : <ChevronsRight size={22} />}
      </button>
    </div>
  );
}

type Stage = "review" | "sign" | "send" | "confirm" | "done" | "error";
/**
 * The wallet step, simulated. It shows what a wallet would ask you to sign, then walks through signing, sending and
 * confirming with short pauses. Nothing is signed or sent: the contest build has no wallet. Every screen says so.
 */
export function WalletFlow({ issuer, mint, sym, pay, get, venue, checks, canSign, onCommit, onClose }: {
  issuer: string; mint: string; sym: string; pay: number; get: number; venue: string;
  checks: React.ReactNode;
  /** Returns an error text if the quote can no longer be used, else null. */
  canSign: () => string | null;
  onCommit: () => void;
  onClose: () => void;
}) {
  const tx = useTx();
  const [stage, setStage] = useState<Stage>("review");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!["sign", "send", "confirm"].includes(stage)) return;
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next: Record<string, Stage> = { sign: "send", send: "confirm", confirm: "done" };
    const t = setTimeout(() => setStage(next[stage]), reduce ? 250 : stage === "send" ? 1300 : 950);
    return () => clearTimeout(t);
  }, [stage]);
  useEffect(() => {
    if (stage !== "done") return;
    onCommit();
    const t = setTimeout(onClose, 700);
    return () => clearTimeout(t);
  }, [stage]);
  const steps: [Stage, string][] = [["sign", tx("签名", "Sign")], ["send", tx("发送到 Solana", "Send to Solana")], ["confirm", tx("确认成交", "Confirm")]];
  const order: Stage[] = ["review", "sign", "send", "confirm", "done"];
  const at = order.indexOf(stage);
  return (
    <Dialog title={tx("模拟钱包", "Simulated wallet")} onClose={() => (["review", "error"].includes(stage) ? onClose() : undefined)}>
      <div className="wallet-flow" style={issuerVar(issuer)}>
        <div className="wf-head">
          <span className="wf-wallet"><Wallet size={16} />{tx("钱包（模拟）", "Wallet (simulated)")}</span>
          <span className="wf-net">Solana</span>
        </div>
        <p className="wf-ask">{stage === "review" ? tx("这笔交易请求你的签名", "This transaction asks for your signature") : stage === "done" ? tx("模拟成交完成", "Simulated fill complete") : tx("处理中，别关窗口", "Working, keep this open")}</p>
        <div className="wf-swap">
          <div><small>{tx("支付", "You pay")}</small><b className="num">{cash(pay)}</b><span>USDC</span></div>
          <span className="wf-arrow" aria-hidden="true">→</span>
          <div className="get"><small>{tx("预计到手", "You get")}</small><b className="num">{tokens(get)}</b><span><TokenIcon mint={mint} issuer={issuer} size={18} />{sym}</span></div>
        </div>
        <dl className="wf-meta">
          <dt>{tx("发行机构", "Issuer")}</dt><dd>{issuer}</dd>
          <dt>{tx("成交路线", "Route")}</dt><dd>{venue}</dd>
          <dt>{tx("网络费", "Network fee")}</dt><dd>{tx("连上真实钱包后才知道", "Known once a real wallet is connected")}</dd>
        </dl>
        {stage === "review" && <details className="wf-checks"><summary>{tx("下单前替你核对过的事", "What we checked before this order")}</summary>{checks}</details>}
        {at >= 1 && (
          <ol className="wf-steps">
            {steps.map(([k, label]) => {
              const i = order.indexOf(k);
              const state = at > i ? "ok" : at === i ? "now" : "todo";
              return (
                <li key={k} className={state}>
                  <span className="wf-dot">{state === "ok" ? <Check size={14} /> : state === "now" ? <Loader2 size={14} className="spin" /> : null}</span>
                  {label}
                </li>
              );
            })}
          </ol>
        )}
        {stage === "error" && <p className="wf-err">{err}</p>}
        {stage === "review" && (
          <div className="actions">
            <button className="primary" onClick={() => { const e = canSign(); if (e) { setErr(e); setStage("error"); } else setStage("sign"); }}>{tx("签名（模拟）", "Sign (simulated)")}</button>
            <button onClick={onClose}>{tx("取消", "Cancel")}</button>
          </div>
        )}
        {stage === "error" && <div className="actions"><button className="primary" onClick={onClose}>{tx("知道了", "OK")}</button></div>}
        <small className="source">{tx("比赛演示：没有连接钱包，不会签名，也不会上链。正式版这一步由你自己的 Solana 钱包完成。", "Contest demo: no wallet is connected, nothing is signed or sent onchain. In the real version your own Solana wallet does this step.")}</small>
      </div>
    </Dialog>
  );
}
