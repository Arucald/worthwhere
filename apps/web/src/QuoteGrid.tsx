import { useEffect, useRef } from "react";
import { colors } from "../../../packages/quotes/src/index";
import { IssuerMark, issuerVar, tokens, useTx } from "./core";
import type { Cell } from "./venues";

/** Name of a cell's venue as people know it. The aggregate cell says whether a market maker or pools filled it. */
export function cellVenue(c: Cell, tx: (z: string, e: string) => string) {
  if (c.kind === "pool") return c.venue;
  return c.router === "jupiterz" ? tx("Jupiter 做市商", "Jupiter market makers") : tx("Jupiter 聚合", "Jupiter routing");
}

/**
 * Every quote asked for this order, one row per issuer version, one cell per venue.
 * While cooking, cells land one by one; once revealed, the best cell for the pick and the overall worst are marked.
 */
export function QuoteGrid({ cells, syms, phase, best, worst }: {
  cells: Cell[];
  syms: Record<string, string>;
  phase: "cooking" | "done";
  best?: string | null;
  worst?: string | null;
}) {
  const tx = useTx();
  const issuers = [...new Set(cells.map((c) => c.issuer))];
  return (
    <div className={"qgrid " + phase} role="table" aria-label={tx("每个版本、每个场所的报价", "Quotes by version and venue")}>
      {issuers.map((iss, r) => (
        <div className="qrow" role="row" key={iss} style={issuerVar(iss)}>
          <span className="qwho" role="rowheader">
            <IssuerMark issuer={iss} size={26} />
            <span><b>{iss}</b><small className="num">{syms[iss] ?? ""}</small></span>
          </span>
          <span className="qcells">
            {cells.filter((c) => c.issuer === iss && !(phase === "done" && c.kind === "pool" && c.state === "failed")).map((c, i) => (
              <span role="cell" key={c.key}
                className={"qcell " + c.state + (c.kind === "agg" ? " agg" : "") + (best === c.key ? " best" : "") + (worst === c.key ? " worst" : "")}
                style={{ ["--d" as string]: `${(r * 3 + i) * 70}ms` }}>
                <small>{cellVenue(c, tx)}</small>
                <b className="num">
                  {c.state === "ok" ? tokens(c.tokens!) : c.state === "waiting" ? <i className="qdots" aria-label={tx("询价中", "Quoting")} /> : tx("无报价", "No quote")}
                </b>
                {best === c.key && <em>{tx("最多", "Most")}</em>}
                {worst === c.key && <em>{tx("最少", "Fewest")}</em>}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

/** A short burst of light in the winner's colour when the result lands. Nothing runs when motion is reduced. */
export function Burst({ fire, issuer }: { fire: string | null; issuer: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!fire || !cv || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr; ctx.scale(dpr, dpr);
    const palette = [colors[issuer] ?? "#ffffff", "#3ddc97", "#ffffff", colors[issuer] ?? "#ffffff", "#ffd36b"];
    const ox = Math.min(w * 0.28, 260), oy = 96;
    const parts = Array.from({ length: 110 }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5, sp = 4 + Math.random() * 9;
      return { x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 2 + Math.random() * 3.5, c: palette[i % palette.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, ribbon: i % 3 === 0 };
    });
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = (t - t0) / 1600;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.vy += 0.22; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = p.c;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.ribbon) ctx.fillRect(-p.r * 1.6, -p.r * 0.5, p.r * 3.2, p.r); else { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.7, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      if (k < 1) raf = requestAnimationFrame(step); else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [fire]);
  return <canvas className="burst" ref={ref} aria-hidden="true" />;
}
