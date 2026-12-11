import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { colors } from "../../../packages/quotes/src/index";

/* ---------- language ---------- */
export const Lang = createContext(false);
/** tx("中文", "English") picks the text for the current language. Every visible string goes through it. */
export function useTx() {
  const en = useContext(Lang);
  return (zh: string, eng: string) => (en ? eng : zh);
}
export function initialLanguage() {
  const p = new URLSearchParams(location.search).get("lang");
  if (p) return p === "en";
  try {
    const s = localStorage.getItem("ww-lang");
    if (s) return s === "en";
  } catch {}
  return !navigator.language.toLowerCase().startsWith("zh");
}

/* ---------- numbers ---------- */
export const cash = (x: number, d = 0) =>
  (x < 0 ? "-$" : "$") +
  Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
/** A dollar difference. Small non-zero values keep their cents so they never read as $0. */
export function usd(x: number) {
  const a = Math.abs(x);
  if (a === 0) return "$0";
  if (a < 0.01) return (x < 0 ? "-" : "") + "< $0.01";
  return cash(x, a < 10 ? 2 : 0);
}
export const compact = (x: number) =>
  "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(x);
/** $410,000,000 → "$4.1 亿" in Chinese, "$410M" in English. */
export function big(x: number, en: boolean) {
  if (en) return compact(x);
  if (x >= 1e8) return "$" + (x / 1e8).toFixed(x >= 1e9 ? 1 : 2).replace(/\.?0+$/, "") + " 亿";
  if (x >= 1e4) return "$" + Math.round(x / 1e4).toLocaleString("en-US") + " 万";
  return cash(x);
}
/** Adds a space after a trailing digit or letter before Chinese text follows. */
export const sp = (a: string) => (/[\dA-Za-z]$/.test(a) ? a + " " : a);
export const tokens = (x: number) => x.toFixed(x >= 100 ? 2 : 3);
export const pct = (x: number, d = 2) => (x > 0 ? "+" : "") + x.toFixed(d) + "%";

/* ---------- time ---------- */
export function ago(iso: string | number, en: boolean, now = Date.now()) {
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 10) return en ? "just now" : "刚刚";
  if (!en && s >= 172800) return stamp(iso, en);
  if (s < 60) return en ? `${s}s ago` : `${s} 秒前`;
  const m = Math.round(s / 60);
  if (m < 60) return en ? `${m} min ago` : `${m} 分钟前`;
  const h = Math.round(m / 60);
  if (h < 48) return en ? `${h} h ago` : `${h} 小时前`;
  return stamp(iso, en);
}
export function stamp(iso: string | number, en: boolean) {
  const d = new Date(typeof iso === "number" ? iso : Date.parse(iso));
  const hh = String(d.getHours()).padStart(2, "0"),
    mm = String(d.getMinutes()).padStart(2, "0");
  return en
    ? `${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}, ${hh}:${mm}`
    : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hh}:${mm}`;
}
/** Re-renders every `ms` so "x min ago" stays true. */
export function useNow(ms = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/* ---------- routing: #/path?key=value ---------- */
export type Route = { path: string; q: URLSearchParams };
export function readRoute(): Route {
  const [p, s] = location.hash.slice(1).split("?");
  return { path: p || "/", q: new URLSearchParams(s || "") };
}
export function href(path: string, params: Record<string, string | number | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return "#" + path + (s ? "?" + s : "");
}
export function go(path: string, params: Record<string, string | number | undefined> = {}) {
  history.replaceState({ ...(history.state || {}), y: scrollY }, "");
  history.pushState({ y: 0 }, "", href(path, params));
  dispatchEvent(new Event("ww:route"));
  window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  document.dispatchEvent(new Event("ww:navigate"));
}
/** Updates the query of the current page without a new history entry (filters, amounts). */
export function setQuery(params: Record<string, string | number | undefined>) {
  const r = readRoute();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") r.q.delete(k);
    else r.q.set(k, String(v));
  }
  const s = r.q.toString();
  history.replaceState(history.state, "", "#" + r.path + (s ? "?" + s : ""));
}
export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    const pop = (e: PopStateEvent) => {
      on();
      const y = (e.state && e.state.y) || 0;
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior })));
    };
    addEventListener("ww:route", on);
    addEventListener("popstate", pop);
    addEventListener("hashchange", on);
    return () => {
      removeEventListener("ww:route", on);
      removeEventListener("popstate", pop);
      removeEventListener("hashchange", on);
    };
  }, []);
  return route;
}
/** Remembers the scroll position of the current entry, so Back returns to the same place. */
export function useScrollMemory() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(() => history.replaceState({ ...(history.state || {}), y: scrollY }, ""), 150);
    };
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
}

/* ---------- small pieces ---------- */
/** Each issuer's own colour (from its logo), as a CSS custom property for data marks: bars, beams, the chosen row. */
export const issuerVar = (issuer: string) => ({ ["--c" as string]: colors[issuer] ?? "#8a93a6" }) as React.CSSProperties;
/** A number that runs to its new value (ease-out). Starts from `from` on first render; jumps when motion is reduced. */
export function useTween(target: number, ms = 700, from = target) {
  const [v, setV] = useState(from);
  const cur = useRef(from);
  useEffect(() => {
    const a = cur.current;
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || a === target || !Number.isFinite(target)) { cur.current = target; setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), x = a + (target - a) * (1 - Math.pow(1 - k, 3));
      cur.current = x; setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
/** Adds "seen" to a section the first time it scrolls into view, so its bars can grow in. */
export function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver !== "function") { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  });
  return [ref, seen ? " seen" : ""] as const;
}
/** Shows a number counting up to its value, formatted by `fmt`. Screen readers get the final value only. */
export function Count({ value, fmt, from = 0, ms = 700 }: { value: number; fmt: (n: number) => string; from?: number; ms?: number }) {
  const v = useTween(value, ms, from);
  return <><span aria-hidden="true">{fmt(v)}</span><span className="sr-only">{fmt(value)}</span></>;
}
/** Each issuer's own icon (served from /assets/issuers); two-letter mark if the image fails. */
const ISSUER_MARK: Record<string, string> = { xStocks: "xS", Ondo: "On", Backpack: "Bp", Securitize: "Se" };
export function IssuerMark({ issuer, size = 28 }: { issuer: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (ISSUER_MARK[issuer] && !broken)
    return <img className="issuer-mark logo" src={`${import.meta.env.BASE_URL}assets/issuers/${issuer}.png`} width={size} height={size} alt="" aria-hidden="true" onError={() => setBroken(true)} />;
  return (
    <i className="issuer-mark num" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {ISSUER_MARK[issuer] ?? issuer.slice(0, 2)}
    </i>
  );
}
/** Token icons the issuers publish (served from /assets/logos). Only these mints have one; others fall back to the issuer mark. */
const TOKEN_ICONS = new Set(["123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo", "14Tqdo8V1FhzKsE3W2pFsZCzYPQxxupXRcqw9jv6ondo", "5u6KDiNJXxX4rGMfYT4BApZQC5CuDNrG6MHkwp1ondo", "6xHEyem9hmkGtVq6XGCiQUGpPsHBaoYuYdFNZa5ondo", "AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8", "AMZNw7cwU9L9c7ewZXxTws2PwQYxBGm2Rxg3FLDBJz9B", "BVdXGvmgi6A9oAiwWvBvP76fyTqcCNRJMM7zMN6ondo", "CRCL4kkDNmBCRjfrKJGqSnx7UsboEnjFpTTEvs5KmNmi", "CoiNzDC8qN2NiBy4ExBPHyVRFNq8J3Pvubq4HurSiVNq", "FRmH6iRkMr33DLG6zVLR7EM4LojBFAuq6NtFzG6ondo", "FSz4ouiqXpHuGPcpacZfTzbMjScoj5FfzHkiyu2ondo", "GooGLMvZtJZXHdNZy95RUrAMCCKxV6ghK3qE5ddBgVm5", "HooDYv5RewLRiMLnEVq3VJqdqxhuE6c5eYvqejMC3e9A", "HrYNm6jTQ71LoFphjVKBTdAE4uja7WsmLG8VxB8ondo", "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo", "METAaH6MMZZgy2CTEJq3QdNi7AFVTV3NxHFBfFgLEDd", "MSTRdWXMeZxdE8osAQy3fA4rvTY5rgummDSMEx6U7Nz", "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv", "QQQvDYxG7g11Rr4rnaJqDddmP9ocH74YhE3mDaG37R9", "SPYBo66VJPFjh1pXMb9Le53kDYWTK1zzYVDeVRWtsbi", "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S", "Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg", "Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu", "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ", "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN", "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ", "Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu", "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W", "XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX", "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1", "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg", "bbahNA5vT9WJeYft8tALrH1LXWffjwqVoUbqYa1ondo", "fDxs5y12E7x7jBwCKBXGqt71uJmCWsAQ3Srkte6ondo", "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo", "k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo"]);
/** A token version's own icon, as the issuer publishes it. Used only where a specific token version is shown. */
export function TokenIcon({ mint, issuer, size = 28 }: { mint: string; issuer: string; size?: number }) {
  if (!TOKEN_ICONS.has(mint)) return <IssuerMark issuer={issuer} size={size} />;
  return <img className="token-icon" src={`${import.meta.env.BASE_URL}assets/logos/${mint}.webp`} width={size} height={size} alt="" loading="lazy" />;
}
/** Company logos, taken from the Backpack token icons (company mark on a plain field). Initial letter where none ships. */
const STOCK_LOGO: Record<string, string> = {
  AAPL: "AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8", AMZN: "AMZNw7cwU9L9c7ewZXxTws2PwQYxBGm2Rxg3FLDBJz9B",
  CRCL: "CRCL4kkDNmBCRjfrKJGqSnx7UsboEnjFpTTEvs5KmNmi", COIN: "CoiNzDC8qN2NiBy4ExBPHyVRFNq8J3Pvubq4HurSiVNq",
  GOOGL: "GooGLMvZtJZXHdNZy95RUrAMCCKxV6ghK3qE5ddBgVm5", HOOD: "HooDYv5RewLRiMLnEVq3VJqdqxhuE6c5eYvqejMC3e9A",
  META: "METAaH6MMZZgy2CTEJq3QdNi7AFVTV3NxHFBfFgLEDd", MSTR: "MSTRdWXMeZxdE8osAQy3fA4rvTY5rgummDSMEx6U7Nz",
  NVDA: "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv", QQQ: "QQQvDYxG7g11Rr4rnaJqDddmP9ocH74YhE3mDaG37R9",
  SPY: "SPYBo66VJPFjh1pXMb9Le53kDYWTK1zzYVDeVRWtsbi", TSLA: "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S",
};
export function StockMark({ tic, size = 32 }: { tic: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const mint = STOCK_LOGO[tic];
  if (mint && !broken)
    return <img className="stock-mark logo" src={`${import.meta.env.BASE_URL}assets/logos/${mint}.webp`} width={size} height={size} alt="" aria-hidden="true" onError={() => setBroken(true)} />;
  return (
    <i className="stock-mark num" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {tic[0]}
    </i>
  );
}
export function IssuerName({ issuer, muted = false }: { issuer: string; muted?: boolean }) {
  return (
    <span className={"issuer" + (muted ? " muted" : "")}>
      <IssuerMark issuer={issuer} size={22} />
      {issuer}
    </span>
  );
}
/** Accessible dialog: Escape closes, Tab stays inside, focus returns to the opener. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current!;
    const focusables = () =>
      Array.from(el.querySelectorAll<HTMLElement>("button,a[href],input,select,textarea,[tabindex]:not([tabindex='-1'])")).filter((x) => !x.hasAttribute("disabled"));
    focusables()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const html = document.documentElement, prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      html.style.overflow = prev;
      opener?.focus?.();
    };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={box} role="dialog" aria-modal="true" aria-label={title} className="card modal">
        {children}
      </section>
    </div>
  );
}

/** A tiny line of recent prices: green when the last point is above the first, red when below. */
export function Spark({ data, w = 96, h = 28 }: { data: number[] | null | undefined; w?: number; h?: number }) {
  if (!data || data.length < 2) return <span className="spark none" style={{ width: w, height: h }} aria-hidden="true" />;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (w - 4) + 2, h - 3 - ((v - lo) / span) * (h - 6)] as const);
  const up = data[data.length - 1] >= data[0];
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const [ex, ey] = pts[pts.length - 1];
  return (
    <svg className={"spark " + (up ? "up" : "down")} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={`${d}L${ex},${h}L2,${h}Z`} className="area" />
      <path d={d} className="line" />
      <circle cx={ex} cy={ey} r="2.5" className="dot" />
    </svg>
  );
}
/** Signed percent with its colour class: gain (green) or loss (red). */
export function Delta({ v, d = 2, invert = false, signed = false }: { v: number | null | undefined; d?: number; invert?: boolean; signed?: boolean }) {
  if (v == null || !Number.isFinite(v)) return <span className="delta none">—</span>;
  const good = invert ? v < 0 : v > 0;
  const cls = Math.abs(v) < 0.005 ? "flat" : good ? "gain" : "loss";
  return <span className={"delta num " + cls}>{signed ? (v > 0 ? "+" : v < 0 ? "−" : "") : v > 0 ? "▲" : v < 0 ? "▼" : ""}{Math.abs(v).toFixed(d)}%</span>;
}
