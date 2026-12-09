import {useMotion} from './useMotion';
import zhCopy from "./i18n/zh.json";
import enCopy from "./i18n/en.json";
import React, {
  useState,
  useEffect,
  useRef,
  lazy,
  Suspense,
  createContext,
  useContext,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Wallet,
  Repeat2,
  ShieldCheck,
  ChevronDown,
  Check,
  Terminal,
  ArrowLeft,
  ExternalLink,
} from "lucide-react";
import {
  stocks,
  quoteStock,
  spreadRows,
  venueLeaders,
  chainLeaders,
  snapshotTime,
} from "./data";
import { colors, type Ranked } from "../../../packages/quotes/src/index";
import marketSnapshot from "../../../demo-data/market.json";
import "./tokens.css";
import "./styles.css";
const Prism = lazy(() => import("./Prism"));
const Lang = createContext(false);
function translate(english: boolean, key: string, fallback?: string) {
  return (
    (english ? enCopy : zhCopy)[key as keyof typeof zhCopy] ??
    (english ? (fallback ?? key) : key)
  );
}
const useText = () => {
  const en = useContext(Lang);
  return (key: string, fallback?: string) => translate(en, key, fallback);
};
const cash = (x: number, d = 0) =>
  "$" +
  x.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
const compact = (x: number) =>
  "$" +
  Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(x);
function initialLanguage() {
  const p = new URLSearchParams(location.search).get("lang");
  if (p) return p === "en";
  try {
    const s = localStorage.getItem("ww-lang");
    if (s) return s === "en";
  } catch {}
  return !navigator.language.startsWith("zh");
}
function path() {
  return location.hash.slice(1).split("?")[0] || "/";
}
function App() {
  const [english, setEnglish] = useState(initialLanguage),
    [page, setPage] = useState(path),
    [symbol, setSymbol] = useState(
      new URLSearchParams(location.hash.split("?")[1] || location.search).get(
        "symbol",
      ) || "NVDA",
    );
  const [amount, setAmount] = useState(10000);
  const [wallet, setWallet] = useState(false);
  useMotion(page);
  useEffect(() => {
    const change = () => setPage(path());
    addEventListener("popstate", change);
    return () => removeEventListener("popstate", change);
  }, []);
  useEffect(() => {
    document.documentElement.lang = english ? "en" : "zh-CN";
    try {
      localStorage.setItem("ww-lang", english ? "en" : "zh");
    } catch {}
  }, [english]);
  const nav = (to: string, s?: string) => {
    if (s) setSymbol(s);
    history.pushState(null, "", "#" + to + (s ? "?symbol=" + s : ""));
    setPage(to);
    window.scrollTo({ top: 0, behavior: "instant" });
    document.dispatchEvent(new Event("ww:navigate"));
  };
  const t = (key: string, fallback?: string) =>
    translate(english, key, fallback);
  return (
    <Lang.Provider value={english}>
      <div className="site">
        <header>
          <a
            className="brand"
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              nav("/");
            }}
          >
            {english ? (
              "Worthwhere"
            ) : (
              <>
                哪里值得买 <span>Worthwhere</span>
              </>
            )}
          </a>
          <nav>
            {[
              ["/trade", "比价交易", "Compare & trade"],
              ["/market", "全市场 Dashboard", "Market dashboard"],
              ["/agent", "接入 AI Agent", "For AI agents"],
            ].map(([to, z, e]) => (
              <a
                href={"#" + to}
                className={page === to ? "active" : ""}
                onClick={(ev) => {
                  ev.preventDefault();
                  nav(to);
                }}
                key={to}
              >
                {t(z, e)}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <span className="badge demo">{t("text_001")}</span>
            <div className="language" aria-label="Language">
              <button
                className={!english ? "selected" : ""}
                onClick={() => setEnglish(false)}
              >
                中
              </button>
              <button
                className={english ? "selected" : ""}
                onClick={() => setEnglish(true)}
              >
                EN
              </button>
            </div>
            <button className="primary wallet" onClick={() => setWallet(true)}>
              <Wallet size={16} />
              {t("text_002")}
            </button>
          </div>
        </header>
        {page === "/" ? (
          <Home {...{ symbol, setSymbol, amount, setAmount, nav, english }} />
        ) : page === "/trade" ? (
          <Trade
            key={symbol}
            {...{ symbol, setSymbol, amount, setAmount, english }}
          />
        ) : page === "/market" ? (
          <Market nav={nav} />
        ) : page === "/agent" ? (
          <Agent />
        ) : (
          <section className="card notfound">
            <h1>404</h1>
            <p>{t("text_003")}</p>
            <button onClick={() => nav("/")}>{t("text_004")}</button>
          </section>
        )}
        <footer>
          <span>{t("text_005")}</span>
          <span>{t("text_006")}</span>
        </footer>
      </div>
      {wallet && (
        <div className="modal-backdrop" onClick={() => setWallet(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-title"
            className="card modal"
            onClick={(e) => e.stopPropagation()}
          >
            <Wallet />
            <h2 id="wallet-title">{t("text_007")}</h2>
            <p>{t("text_008")}</p>
            <button
              autoFocus
              className="primary"
              onClick={() => setWallet(false)}
            >
              {t("text_009")}
            </button>
          </section>
        </div>
      )}
    </Lang.Provider>
  );
}
type Controls = {
  symbol: string;
  setSymbol: (s: string) => void;
  amount: number;
  setAmount: (n: number) => void;
  english: boolean;
};
type Navigate = (to: string, symbol?: string) => void;
function Snapshot({ estimate = false }: { estimate?: boolean }) {
  const t = useText();
  return (
    <small className="source">
      {t("text_010")}
      {estimate && t("text_011")}
    </small>
  );
}
function Issuer({ q }: { q: { issuer: string; logo?: string | null } }) {
  return (
    <span className="issuer">
      <i style={{ background: colors[q.issuer] }} />
      {q.issuer}
    </span>
  );
}
function useQuotes(symbol: string, amount: number, english: boolean) {
  const [shown, setShown] = useState<Ranked[]>([]),
    [done, setDone] = useState(false),
    [cycle, setCycle] = useState(0);
  const result = quoteStock(symbol, amount),
    key = JSON.stringify([symbol, amount, english, cycle]);
  useEffect(() => {
    setShown([]);
    setDone(false);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ordered = [...result.rows].sort((a, b) =>
      a.issuer.localeCompare(b.issuer),
    );
    ordered.forEach((q, i) =>
      timers.push(
        setTimeout(
          () => setShown((old) => [...old, q]),
          reduced ? 0 : 700 + 420 * (i + 1) + (i % 2) * 110,
        ),
      ),
    );
    timers.push(
      setTimeout(
        () => {
          setShown(result.rows);
          setDone(true);
        },
        reduced ? 0 : 700 + 420 * ordered.length + 610,
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [key]);
  return { ...result, shown, done, cycle, retry: () => setCycle((c) => c + 1) };
}
function verdict(
  q: ReturnType<typeof quoteStock>,
  t: (z: string, e?: string) => string,
) {
  if (!q.best) return t("text_012");
  if (!q.second) return t("text_013");
  if (q.close)
    return t(
      `各家差不到 ${cash(Math.max(1, Math.ceil(q.gapUsd!)))}，选哪家都行`,
      `Less than ${cash(Math.max(1, Math.ceil(q.gapUsd!)))} apart. Any of them is fine.`,
    );
  return t(
    `去 ${q.best.issuer}，比第二名多拿 ${cash(q.gapUsd!)}`,
    `Go with ${q.best.issuer}: ${cash(q.gapUsd!)} more than the runner-up`,
  );
}
function Chips({
  symbol,
  setSymbol,
  amount,
  setAmount,
}: {
  symbol: string;
  setSymbol: (s: string) => void;
  amount: number;
  setAmount: (n: number) => void;
}) {
  return (
    <div className="chips-stack">
      <div className="chips">
        {["NVDA", "AAPL", "TSLA", "SPY"].map((s) => (
          <button
            aria-pressed={s === symbol}
            key={s}
            onClick={() => setSymbol(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="chips">
        {[1000, 10000, 50000].map((n) => (
          <button
            aria-pressed={n === amount}
            key={n}
            onClick={() => setAmount(n)}
          >
            {cash(n)}
          </button>
        ))}
      </div>
    </div>
  );
}
function QuoteLog({
  q,
  amount,
  symbol,
}: {
  q: ReturnType<typeof useQuotes>;
  amount: number;
  symbol: string;
}) {
  const t = useText();
  return (
    <div className="quote-log glass">
      <div className="quote-heading">
        <span>
          {q.done
            ? t(
                `买 ${cash(amount)} ${symbol}，问了 ${q.rows.length} 家`,
                `Buying ${cash(amount)} of ${symbol}, asked ${q.rows.length} issuers`,
              )
            : t(
                `正在向 ${q.rows.length} 家发行方询价`,
                `Asking ${q.rows.length} issuers for quotes`,
              )}
        </span>
        <span>
          {q.done ? t("text_014") : `${q.shown.length} / ${q.rows.length}`}
        </span>
      </div>
      {q.rows.map((row) => {
        const shown = q.shown.find((s) => s.issuer === row.issuer);
        return (
          <div
            className={"quote-row " + (!shown ? "waiting" : "")}
            key={row.issuer}
          >
            <Issuer q={row} />
            <span className="num">
              {shown
                ? `${shown.shares.toFixed(3)} ${t("text_015")}`
                : t("text_016")}
            </span>
          </div>
        );
      })}
      <div className={"verdict " + (q.done ? "visible" : "")}>
        {q.done ? verdict(q, t) : "\u00a0"}
      </div>
    </div>
  );
}
function Home({
  symbol,
  setSymbol,
  amount,
  setAmount,
  nav,
  english,
}: Controls & { nav: Navigate }) {
  const t = useText(),
    q = useQuotes(symbol, amount, english);
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <h1>
            {t("text_017")}
            <br />
            {t("text_018")}
          </h1>
          <p className="intro">{t("text_019")}</p>
          <Chips {...{ symbol, setSymbol, amount, setAmount }} />
          <QuoteLog {...{ q, amount, symbol }} />
          <div className="actions">
            <button className="primary" onClick={() => nav("/trade", symbol)}>
              {t("text_020")}
              <ArrowUpRight size={18} />
            </button>
            <button onClick={() => nav("/agent")}>{t("text_021")}</button>
          </div>
          <Snapshot estimate />
        </div>
        <div className="hero-art">
          <Suspense fallback={<div className="prism" />}>
            <Prism
              rows={q.shown}
              completed={q.done}
              english={english}
              cycle={q.cycle + amount + symbol.charCodeAt(0)}
            />
          </Suspense>
        </div>
      </section>
      <section className="home-section trends">
        <h2>
          {t("text_022")}
          <br />
          {t("text_023")}
        </h2>
        <div className="three-grid">
          {[
            [t("text_024"), t("text_025"), t("text_026")],
            [t("text_027"), t("text_028"), t("text_029")],
            [t("text_030"), t("text_031"), t("text_029")],
          ].map(([n, label, date]) => (
            <div className="glass stat" key={n}>
              <strong>{n}</strong>
              <p>{label}</p>
              <small>{date}</small>
            </div>
          ))}
        </div>
        <div className="ribbon">
          <span>{t("text_032")}</span>
          <button onClick={() => nav("/trade")}>
            {t("text_033")}
            <ArrowRight size={18} />
          </button>
        </div>
        <small>{t("text_034")}</small>
      </section>
      <section className="home-section split">
        <div>
          <h2>
            {t("text_035")}
            <br />
            {t("text_036")}
          </h2>
          <p>{t("text_037")}</p>
          <p>
            {t("text_038")} <b className="num">{cash(stocks[0].fair, 3)}</b>
          </p>
          <Snapshot />
        </div>
        <div className="price-map">
          <div className="stock-node">
            NVDA<small>{t("text_039")}</small>
          </div>
          <div className="map-links">
            <svg viewBox="0 0 140 270" preserveAspectRatio="none">
              <path d="M0 135 C70 135 55 40 140 40" stroke={colors.Backpack} />
              <path d="M0 135 H140" stroke={colors.xStocks} />
              <path d="M0 135 C70 135 55 230 140 230" stroke={colors.Ondo} />
            </svg>
          </div>
          <div className="map-prices">
            {quoteStock("NVDA", 10000)
              .rows.slice(0, 3)
              .map((row) => (
                <div
                  className="card"
                  style={{ borderLeftColor: colors[row.issuer] }}
                  key={row.issuer}
                >
                  <Issuer q={row} />
                  <b className="num">{cash(row.price, 3)}</b>
                </div>
              ))}
          </div>
        </div>
      </section>
      <section className="home-section">
        <h2>{t("text_040")}</h2>
        <p>{t("text_041")}</p>
        <div className="three-grid features">
          {[
            [t("text_042"), t("text_043")],
            [t("text_044"), t("text_045")],
            [t("text_046"), t("text_047")],
          ].map(([title, body], i) => (
            <div className="card" key={title}>
              <MiniChart kind={i} />
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="home-section">
        <div className="section-heading">
          <h2>{t("text_048")}</h2>
          <Snapshot estimate />
        </div>
        <SpreadTable nav={nav} />
        <button className="text-link" onClick={() => nav("/market")}>
          {t("text_049")}
          <ArrowRight size={16} />
        </button>
      </section>
      <section className="safety">
        {[
          [Wallet, t("text_050")],
          [Repeat2, t("text_051")],
          [ShieldCheck, t("text_052")],
        ].map(([Icon, label], i) => {
          const I = Icon as typeof Wallet;
          return (
            <div key={i}>
              <I size={22} />
              <span>{label as string}</span>
            </div>
          );
        })}
      </section>
      <section className="card agent-banner split">
        <div>
          <h2>{t("text_053")}</h2>
          <p>{t("text_054")}</p>
          <button className="primary" onClick={() => nav("/agent")}>
            {t("text_055")}
          </button>
        </div>
        <pre>{`GET /v1/quote?symbol=NVDA&amount=10000\n← 402  ${t("text_056")}  0.01 USDC\n→ ${t("text_057")}\n← 200 ${t("text_058")}`}</pre>
      </section>
    </main>
  );
}
function MiniChart({ kind }: { kind: number }) {
  return (
    <svg className="mini-chart" viewBox="0 0 300 100" aria-hidden="true">
      {kind === 0 ? (
        <>
          {[240, 180, 120].map((w, i) => (
            <rect
              key={w}
              x="0"
              y={12 + i * 28}
              width={w}
              height="16"
              rx="3"
              fill={[colors.Backpack, colors.xStocks, colors.Ondo][i]}
            />
          ))}
        </>
      ) : kind === 1 ? (
        <>
          <path d="M0 85 Q160 80 280 5" stroke={colors.Backpack} />
          <path d="M0 45 L280 50" stroke={colors.Ondo} />
          <circle cx="184" cy="47" r="9" stroke="var(--text)" />
        </>
      ) : (
        <>
          <rect x="0" y="45" width="280" height="12" rx="6" fill="var(--bg)" />
          <rect x="90" y="45" width="95" height="12" fill="var(--line)" />
          <path d="M140 25V80" stroke="var(--muted)" />
          <circle cx="115" cy="51" r="10" fill="var(--text)" />
        </>
      )}
    </svg>
  );
}
function SpreadTable({ nav }: { nav: Navigate }) {
  const t = useText(),
    rows = spreadRows().slice(0, 5),
    max = rows[0]?.gap || 1;
  return (
    <div className="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>{t("text_059")}</th>
            <th>{t("text_060")}</th>
            <th>{t("text_061")}</th>
            <th>{t("text_062")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.symbol}>
              <td>
                <b>{s.symbol}</b>
                <small>
                  {t(
                    s.cn,
                    stocks.find((x) => x.tic === s.symbol)?.id ?? s.symbol,
                  )}
                </small>
              </td>
              <td>
                <Issuer q={s.best} />
              </td>
              <td>
                <Issuer q={s.worst!} />
              </td>
              <td>
                <div className="cost-bar">
                  <b>{cash(s.gap)}</b>
                  <span style={{ width: Math.max(2, (s.gap / max) * 130) }} />
                </div>
              </td>
              <td>
                <button
                  className="text-link"
                  onClick={() => nav("/trade", s.symbol)}
                >
                  {t("text_063")}
                  <ArrowUpRight size={14} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function reason(row: Ranked, t: (a: string, b?: string) => string) {
  switch (row.reason) {
    case "whitelist":
      return t("text_064");
    case "no-exit":
      return t("text_065");
    case "exit-loss":
      return t(
        `卖回损耗 ${row.roundTripPct?.toFixed(2)}%`,
        `Sell-back costs ${row.roundTripPct?.toFixed(2)}%`,
      );
    case "deviation":
      return t("text_066");
    case "no-reference":
      return t("text_067");
    default:
      return "";
  }
}
function Trade({ symbol, setSymbol, amount, setAmount, english }: Controls) {
  const t = useText(),
    [input, setInput] = useState(amount),
    [side, setSide] = useState<"buy" | "sell">("buy"),
    [receipt, setReceipt] = useState(false),
    [slider, setSlider] = useState(0),
    [open, setOpen] = useState(false);
  const q = useQuotes(symbol, amount, english),
    best = q.best;
  const [seller, setSeller] = useState(q.stock.versions[0].iss);
  useEffect(() => {
    const id = setTimeout(() => {
      setAmount(input);
      setReceipt(false);
      setSlider(0);
    }, 350);
    return () => clearTimeout(id);
  }, [input]);
  const chosen =
    side === "buy" ? best : (q.rows.find((r) => r.issuer === seller) ?? best);
  function confirm() {
    if (q.done && chosen) {
      setReceipt(true);
      setSlider(0);
    }
  }
  const lossMax = Math.max(
    1,
    ...q.rows.map((r) => (best ? (best.shares - r.shares) * q.stock.fair : 0)),
  );
  return (
    <main className="trade-layout">
      <aside>
        <div className="card order-card">
          <div className="segmented">
            {(["buy", "sell"] as const).map((s) => (
              <button
                key={s}
                className={s === side ? "selected" : ""}
                onClick={() => {
                  setSide(s);
                  setReceipt(false);
                  setSlider(0);
                }}
              >
                {s === "buy" ? t("text_068") : t("text_069")}
              </button>
            ))}
          </div>
          <label>
            {t("text_059")}
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              {stocks.map((s) => (
                <option key={s.tic} value={s.tic}>
                  {s.tic} · {english ? s.id : s.cn}
                </option>
              ))}
            </select>
          </label>
          {side === "sell" && (
            <label>
              {t("text_070")}
              <select
                value={seller}
                onChange={(e) => {
                  setSeller(e.target.value);
                  setReceipt(false);
                }}
              >
                {q.stock.versions.map((v) => (
                  <option key={v.iss}>{v.iss}</option>
                ))}
              </select>
            </label>
          )}
          <div className="amount-heading">
            <label htmlFor="amount">{t("text_071")}</label>
            <strong>{cash(input)}</strong>
          </div>
          <input
            id="amount"
            aria-label={t("text_072")}
            type="range"
            min="0"
            max="100"
            step="0.1"
            value={(Math.log(input / 1000) / Math.log(50)) * 100}
            onChange={(e) =>
              setInput(
                Math.round(
                  (1000 * Math.pow(50, Number(e.target.value) / 100)) / 100,
                ) * 100,
              )
            }
          />
          <div className="chips">
            {[1000, 10000, 50000].map((n) => (
              <button
                key={n}
                aria-pressed={input === n}
                onClick={() => setInput(n)}
              >
                {compact(n)}
              </button>
            ))}
          </div>
          <button
            className="full"
            onClick={() => {
              q.retry();
              setReceipt(false);
            }}
          >
            {q.done
              ? t("text_073")
              : t(
                  `正在询价，已返回 ${q.shown.length} / ${q.rows.length}`,
                  `Getting quotes, ${q.shown.length} / ${q.rows.length} back`,
                )}
          </button>
          <Snapshot estimate />
        </div>
        <div className="card reference-card">
          <small>{t("text_038")}</small>
          <h3>{cash(q.stock.fair, 3)}</h3>
          <p>{t("text_074")}</p>
          <Snapshot />
        </div>
      </aside>
      <div className="trade-content">
        <section
          className={"card conclusion glass " + (receipt ? "receipt" : "")}
          aria-live="polite"
        >
          {receipt ? (
            <>
              <Check size={32} />
              <h2>
                {t(
                  `已模拟${side === "buy" ? "买入" : "卖出"} ${chosen?.shares.toFixed(3)} 股 ${symbol}`,
                  `Simulated ${side}: ${chosen?.shares.toFixed(3)} ${symbol} shares`,
                )}
              </h2>
              <p>{t("text_075")}</p>
              <button onClick={() => setReceipt(false)}>{t("text_009")}</button>
            </>
          ) : !q.done ? (
            <>
              <h2>
                {t(
                  `正在问 ${q.rows.length} 家发行方`,
                  `Asking ${q.rows.length} issuers`,
                )}
              </h2>
              <progress value={q.shown.length} max={q.rows.length} />
              <QuoteLog {...{ q, amount, symbol }} />
            </>
          ) : (
            <>
              <div className="conclusion-top">
                <div>
                  <small>
                    {t(
                      `买 ${cash(amount)} ${symbol}，快照估算`,
                      `Buying ${cash(amount)} of ${symbol} · snapshot estimate`,
                    )}
                  </small>
                  <h2>{chosen?.issuer ?? t("text_076")}</h2>
                  <h3>
                    {side === "buy"
                      ? verdict(q, t)
                      : t(
                          `模拟持有 ${chosen?.shares.toFixed(3)} 股，按快照卖价估算`,
                          `Simulated holding: ${chosen?.shares.toFixed(3)} shares, estimated from snapshot sell prices`,
                        )}
                  </h3>
                  <p>
                    {t("text_077")} {chosen?.roundTripPct?.toFixed(2) ?? "—"}%
                  </p>
                  <p>
                    {t("text_078")} {chosen?.deviation?.toFixed(2) ?? "—"}%
                  </p>
                </div>
                <div className="trade-prism">
                  <Suspense fallback={null}>
                    <Prism
                      rows={q.rows}
                      completed
                      english={english}
                      cycle={amount}
                    />
                  </Suspense>
                </div>
              </div>
              <div className="confirm">
                <label htmlFor="confirm">
                  {t(
                    `滑到最右，${side === "buy" ? "买入" : "卖出"} ${chosen?.shares.toFixed(3) ?? "—"} 股（模拟）`,
                    `Slide to ${side} ${chosen?.shares.toFixed(3) ?? "—"} shares (simulated)`,
                  )}
                </label>
                <input
                  id="confirm"
                  type="range"
                  min="0"
                  max="100"
                  value={slider}
                  disabled={!chosen}
                  onChange={(e) => {
                    const n = +e.target.value;
                    setSlider(n);
                    if (n >= 96) confirm();
                  }}
                  onPointerUp={() => setSlider(0)}
                />
                <small>{t("text_079")}</small>
              </div>
            </>
          )}
        </section>
        <section className="card">
          <div className="section-heading">
            <h3>{t("text_080")}</h3>
            <small>{t("text_081")}</small>
          </div>
          {q.rows.map((row) => {
            const available = q.shown.some((r) => r.issuer === row.issuer),
              loss = best
                ? Math.max(0, (best.shares - row.shares) * q.stock.fair)
                : 0;
            return (
              <div className="comparison-row" key={row.issuer}>
                <div>
                  <Issuer q={row} />
                  <small>{reason(row, t) || t("text_082")}</small>
                </div>
                <b>
                  {available ? row.shares.toFixed(3) : "—"}{" "}
                  <small>{t("text_015")}</small>
                </b>
                <div className="track">
                  <span
                    style={{
                      width: available
                        ? `${Math.min(100, (loss / lossMax) * 100)}%`
                        : 0,
                      background: colors[row.issuer],
                    }}
                  />
                </div>
                <span>
                  {available
                    ? row === best
                      ? t("text_083")
                      : cash(loss)
                    : "—"}
                </span>
              </div>
            );
          })}
        </section>
        <button className="mobile-details full" onClick={() => setOpen(!open)}>
          {t("text_084")}
          <ChevronDown size={18} />
        </button>
        <div className={"trade-details " + (open ? "open" : "")}>
          <VenueTable symbol={symbol} nav={() => {}} />
          <div className="two-grid">
            <section className="card">
              <h3>{t("text_046")}</h3>
              <p>
                {best
                  ? t(
                      `和参考价比${best.deviation! < 0 ? "便宜" : "贵"} ${Math.abs(best.deviation!).toFixed(2)}%`,
                      `${Math.abs(best.deviation!).toFixed(2)}% ${best.deviation! < 0 ? "cheaper" : "pricier"} than reference`,
                    )
                  : t("text_085")}
              </p>
              <div className="gauge">
                <div />
                <i
                  style={{
                    left: `${50 + Math.max(-1, Math.min(1, best?.deviation || 0)) * 50}%`,
                    background: colors[best?.issuer || "Backpack"],
                  }}
                />
              </div>
              <div className="spread-labels">
                <small>{t("text_086")}</small>
                <small>{t("text_087")}</small>
              </div>
              <Snapshot />
            </section>
            <section className="card">
              <h3>{t("text_088")}</h3>
              <AmountChart symbol={symbol} amount={amount} />
              <small>{t("text_089")}</small>
            </section>
          </div>
          <section className="card table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    t("text_090"),
                    t("text_091"),
                    t("text_092"),
                    t("text_093"),
                    t("text_094"),
                    t("text_095"),
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.rows.map((row) => (
                  <tr key={row.issuer}>
                    <td>
                      <Issuer q={row} />
                    </td>
                    <td>{cash(row.price, 3)}</td>
                    <td>{row.shares.toFixed(3)}</td>
                    <td>{row.roundTripPct?.toFixed(2) ?? "—"}%</td>
                    <td>{row.holders?.toLocaleString() ?? "—"}</td>
                    <td>
                      <a
                        href={"https://solscan.io/token/" + row.mint}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {row.mint.slice(0, 4)}…{row.mint.slice(-4)}{" "}
                        <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <details>
              <summary>{t("text_096")}</summary>
              <pre>
                {JSON.stringify(
                  {
                    asOf: snapshotTime,
                    kind: "snapshot-estimate",
                    amount,
                    ranking: q.rows,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          </section>
        </div>
      </div>
    </main>
  );
}
function AmountChart({ symbol, amount }: { symbol: string; amount: number }) {
  const s = stocks.find((s) => s.tic === symbol)!;
  const deviations = s.versions
    .filter((v) => v.iss !== "Securitize")
    .flatMap((v) =>
      v.buy
        .filter((p): p is number => p !== null)
        .map((p) => ((p ?? s.fair) / s.fair - 1) * 100),
    );
  const lo = Math.min(-0.2, ...deviations),
    hi = Math.max(0.2, ...deviations),
    y = (v: number) => 120 - ((v - lo) / (hi - lo)) * 100;
  return (
    <svg
      className="amount-chart"
      viewBox="0 0 400 160"
      role="img"
      aria-label="Price deviation by order size"
    >
      <path d={`M35 ${y(0)}H340`} stroke="var(--line-strong)" />
      <path
        d={`M${35 + (Math.log(amount / 1000) / Math.log(50)) * 300} 10V125`}
        stroke="var(--muted)"
        strokeDasharray="4 4"
      />
      {s.versions
        .filter((v) => v.iss !== "Securitize")
        .map((v) => (
          <g key={v.iss}>
            <polyline
              fill="none"
              stroke={colors[v.iss]}
              strokeWidth="2"
              points={v.buy
                .map((p, i) =>
                  p === null
                    ? ""
                    : `${[35, 211, 335][i]},${y((p / s.fair - 1) * 100)}`,
                )
                .join(" ")}
            />
            <text
              x="342"
              y={y(((v.buy[2] ?? s.fair) / s.fair - 1) * 100)}
              fill={colors[v.iss]}
              fontSize="9"
            >
              {v.iss}
            </text>
          </g>
        ))}
      {[1000, 10000, 50000].map((n, i) => (
        <text
          key={n}
          x={[35, 211, 335][i]}
          y="150"
          fill="var(--muted)"
          fontSize="11"
        >
          {compact(n)}
        </text>
      ))}
      <text x="0" y="18" fill="var(--muted)" fontSize="10">
        {hi.toFixed(1)}%
      </text>
      <text x="0" y="123" fill="var(--muted)" fontSize="10">
        {lo.toFixed(1)}%
      </text>
    </svg>
  );
}
function VenueTable({ symbol, nav }: { symbol: string; nav: Navigate }) {
  const t = useText(),
    s = stocks.find((s) => s.tic === symbol)!;
  return (
    <section className="card table-wrap">
      <h3>
        {t(
          `同一只 ${symbol}，全网各卖多少`,
          `The same ${symbol}, across venues`,
        )}
      </h3>
      <p className="source">{t("text_097")}</p>
      <table>
        <thead>
          <tr>
            {[
              t("text_098"),
              t("text_099"),
              t("text_100"),
              t("text_101"),
              t("text_102"),
              t("text_103"),
            ].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.venues.map((v, i) => {
            const dev = (v.px / s.fair - 1) * 100;
            return (
              <tr key={i}>
                <td>
                  <span className="chain-tag">
                    {v.type === "cex" ? t("text_104") : v.chain}
                  </span>{" "}
                  {v.venue}
                </td>
                <td>{v.issuer}</td>
                <td>{cash(v.px, 3)}</td>
                <td
                  style={{
                    color: dev < 0 ? "var(--cheaper)" : "var(--pricier)",
                  }}
                >
                  {dev > 0 ? "+" : ""}
                  {dev.toFixed(2)}%
                </td>
                <td>{compact(v.vol)}</td>
                <td>{v.spread?.toFixed(2) ?? "—"}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
function Market({ nav }: { nav: Navigate }) {
  const t = useText(),
    [symbol, setSymbol] = useState("NVDA");
  const spot = stocks.reduce((a, s) => a + s.spotVolume, 0),
    perp = stocks.reduce((a, s) => a + s.perpVol, 0);
  return (
    <main className="market">
      <h1>{t("text_105")}</h1>
      <p>{t("text_106")}</p>
      <Snapshot />
      <div className="four-grid kpis">
        {[
          [compact(marketSnapshot.marketCap), t("text_107")],
          [compact(marketSnapshot.spotVolume), t("text_108")],
          ["46 : 54", t("text_109")],
          ["9×", t("text_110")],
        ].map(([v, l]) => (
          <div className="card" key={l}>
            <small>{l}</small>
            <strong>{v}</strong>
            <Snapshot />
          </div>
        ))}
      </div>
      <div className="two-grid">
        <Leader
          title={t("text_111")}
          rows={marketSnapshot.CEX.map((r) => [
            String(r[0]),
            Number(r[1]) * 1e6,
          ])}
          note={t("text_112")}
        />
        <Leader
          title={t("text_113")}
          rows={marketSnapshot.CHN.map((r) => [
            String(r[0]),
            Number(r[1]) * 1e6,
          ])}
          note={t("text_114")}
        />
      </div>
      <div className="market-select">
        <label>
          {t("text_115")}{" "}
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {stocks.map((s) => (
              <option key={s.tic}>{s.tic}</option>
            ))}
          </select>
        </label>
        <button onClick={() => nav("/trade", symbol)}>
          {t("text_116")}
          <ArrowUpRight size={16} />
        </button>
      </div>
      <VenueTable symbol={symbol} nav={nav} />
      <div className="two-grid">
        <section className="card">
          <h3>{t("text_117")}</h3>
          <HistoryChart />
          <small>{t("text_118")}</small>
        </section>
        <Leader
          title={t("text_119")}
          rows={stocks
            .map((s) => [s.tic, s.perpVol / s.spotVolume] as [string, number])
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)}
          ratio
          note={t("text_120")}
        />
      </div>
      <button className="text-link" onClick={() => nav("/agent")}>
        {t("text_121")}
        <ArrowRight size={18} />
      </button>
    </main>
  );
}
function HistoryChart() {
  return (
    <svg
      viewBox="0 0 500 230"
      className="history-chart"
      role="img"
      aria-label="Historical tokenized stock market cap milestones"
    >
      <path d="M45 25H460 M45 110H460 M45 190H460" stroke="var(--line)" />
      <path
        d="M45 190 L220 159 L340 116 L460 30 L460 190Z"
        fill="var(--xstocks)"
        opacity=".12"
      />
      <path
        d="M45 190 L220 159 L340 116 L460 30"
        fill="none"
        stroke="var(--xstocks)"
        strokeWidth="2"
      />
      {[
        [45, 190, "2025.1", "$30M"],
        [220, 159, "2026.1", "$960M"],
        [340, 116, "2026.7", "$2.3B"],
        [460, 30, "2026.11", "~$4.7B"],
      ].map(([x, y, date, value]) => (
        <g key={String(date)}>
          <circle cx={x} cy={y} r="4" fill="var(--text)" />
          <text
            x={x}
            y={Number(y) - 12}
            textAnchor="middle"
            fill="var(--text)"
            fontSize="12"
          >
            {value}
          </text>
          <text
            x={x}
            y="216"
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="11"
          >
            {date}
          </text>
        </g>
      ))}
    </svg>
  );
}
function Leader({
  title,
  rows,
  ratio = false,
  note,
}: {
  title: string;
  rows: [string, number][];
  ratio?: boolean;
  note: string;
}) {
  return (
    <section className="card leader">
      <h3>{title}</h3>
      <small>{note}</small>
      {rows.map(([name, value], i) => (
        <div className="leader-row" key={name}>
          <small>{i + 1}</small>
          <b
            style={{ color: name === "Solana" ? "var(--backpack)" : undefined }}
          >
            {name}
          </b>
          <div className="track">
            <span
              style={{
                width: `${(value / rows[0][1]) * 100}%`,
                background:
                  ratio || name === "Solana"
                    ? "var(--backpack)"
                    : name === "Base"
                      ? "var(--xstocks)"
                      : "var(--text)",
              }}
            />
          </div>
          <span>{ratio ? value.toFixed(1) + "×" : compact(value)}</span>
        </div>
      ))}
    </section>
  );
}
function Agent() {
  const t = useText(),
    [symbol, setSymbol] = useState("NVDA"),
    [amount, setAmount] = useState(10000),
    [step, setStep] = useState(0),
    [tab, setTab] = useState("curl");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const result = quoteStock(symbol, amount);
  function play() {
    timers.current.forEach(clearTimeout);
    setStep(0);
    for (let i = 1; i <= 8; i++)
      timers.current.push(setTimeout(() => setStep(i), i * 500));
  }
  const logs = [
    `$ GET /v1/quote?symbol=${symbol}&amount=${amount}`,
    `← 402 Payment Required · ${t("text_122")}`,
    `  0.01 USDC · Solana`,
    t("text_123"),
    `← 200 OK · ${t("text_014")}`,
    `  best: ${result.best?.issuer ?? "none"} · ${result.best?.shares.toFixed(3) ?? "—"} shares`,
    `  as_of: ${snapshotTime}`,
    `  tx: null (${t("text_001")})`,
  ];
  const code =
    tab === "curl"
      ? `# ${t("text_124")}\ncurl "https://<preview-host>/v1/quote?symbol=NVDA&amount=10000"`
      : tab === "TypeScript"
        ? `// ${t("text_125")}\nconst response = await fetch('/v1/quote?symbol=NVDA&amount=10000');\nconst result = await response.json();`
        : JSON.stringify(
            {
              mode: "snapshot",
              as_of: snapshotTime,
              symbol,
              amount_usdc: amount,
              best: result.best
                ? { issuer: result.best.issuer, shares: result.best.shares }
                : null,
              tx: null,
            },
            null,
            2,
          );
  return (
    <main className="agent-page">
      <section className="split agent-hero">
        <div>
          <h1>
            {t("text_126")}
            <br />
            {t("text_127")}
          </h1>
          <p>{t("text_128")}</p>
          <div className="actions">
            <button
              className="primary"
              onClick={() => {
                document
                  .getElementById("try")
                  ?.scrollIntoView({ behavior: "smooth" });
                play();
              }}
            >
              {t("text_129")}
            </button>
            <a
              href="#/agent"
              onClick={(e) => {
                e.preventDefault();
                document
                  .getElementById("api")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="button"
            >
              {t("text_130")}
            </a>
          </div>
          <div className="agent-spec">
            <b>
              0.01 USDC<small>{t("text_131")}</small>
            </b>
            <b>
              x402<small>{t("text_132")}</small>
            </b>
            <b>
              Solana<small>{t("text_133")}</small>
            </b>
          </div>
        </div>
        <div className="terminal">
          <div>
            <span>● ● ●</span> {t("text_134")}
          </div>
          <pre>{logs.slice(0, step || 8).join("\n")}</pre>
        </div>
      </section>
      <section className="home-section">
        <h2>{t("text_135")}</h2>
        <div className="four-grid steps">
          {[
            [t("text_136"), t("text_137")],
            [t("text_138"), t("text_139")],
            [t("text_140"), t("text_141")],
            [t("text_142"), t("text_143")],
          ].map(([a, b], i) => (
            <div
              className={
                "card " +
                (step >= i * 2 + 1 && step <= i * 2 + 2 ? "step-active" : "")
              }
              key={a}
            >
              <small>0{i + 1}</small>
              <h3>{a}</h3>
              <p>{b}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="try" className="card try">
        <h2>{t("text_129")}</h2>
        <div className="actions">
          <select
            aria-label="Stock"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
          >
            {stocks.map((s) => (
              <option key={s.tic}>{s.tic}</option>
            ))}
          </select>
          <select
            aria-label="Amount"
            value={amount}
            onChange={(e) => setAmount(+e.target.value)}
          >
            {[1000, 10000, 50000].map((n) => (
              <option key={n} value={n}>
                {cash(n)}
              </option>
            ))}
          </select>
          <button className="primary" onClick={play}>
            {t("text_144")}
          </button>
        </div>
        <pre aria-live="polite">
          {logs.slice(0, step).join("\n") || t("text_145")}
        </pre>
      </section>
      <section id="api" className="home-section">
        <h2>{t("text_146")}</h2>
        <div className="two-grid">
          <div>
            <div className="card">
              {["quote", "spreads", "market"].map((endpoint) => (
                <div className="api-row" key={endpoint}>
                  <code>GET /v1/{endpoint}</code>
                  <span>0.01 USDC</span>
                </div>
              ))}
            </div>
            <p className="source">{t("text_147")}</p>
          </div>
          <div className="card code-card">
            <div className="tabs">
              {["curl", "TypeScript", "JSON"].map((x) => (
                <button
                  key={x}
                  className={tab === x ? "selected" : ""}
                  onClick={() => setTab(x)}
                >
                  {x}
                </button>
              ))}
            </div>
            <pre>{code}</pre>
          </div>
        </div>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
