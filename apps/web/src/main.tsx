import React, {
  useState,
  useEffect,
  useRef,
  createContext,
  useContext,
  lazy,
  Suspense,
} from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, ArrowRight, Check, X } from "lucide-react";
import { stocks, quoteStock, snapshotTime } from "./data";
import raw from "../../../demo-data/quotes.json";
import {
  colors,
  interpolate,
  type Ranked,
} from "../../../packages/quotes/src/index";
import {
  buyLot,
  sellLot,
  type Ledger,
  type Lot,
} from "../../../packages/quotes/src/ledger";
import "./tokens.css";
import "./styles.css";
const Prism = lazy(() => import("./Prism"));
const Language = createContext(false);
const useT = () => {
  const en = useContext(Language);
  return (zh: string, english: string) => (en ? english : zh);
};
const money = (n: number, d = 2) =>
  "$" +
  n.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
function useMoney() {
  const en = useContext(Language);
  return (n: number) =>
    en
      ? money(n, 0)
      : n >= 1e8
        ? money(n / 1e8, 2) + " 亿"
        : n >= 1e4
          ? money(n / 1e4, 2) + " 万"
          : money(n, 0);
}
function useDesktopArt() {
  const [show, setShow] = useState(
    () =>
      matchMedia(
        "(min-width: 801px) and (prefers-reduced-motion: no-preference)",
      ).matches,
  );
  useEffect(() => {
    const media = matchMedia(
      "(min-width: 801px) and (prefers-reduced-motion: no-preference)",
    );
    const update = () => setShow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return show;
}
function readLocation() {
  const [path, query] = location.hash.slice(1).split("?");
  const p = new URLSearchParams(query);
  const s = p.get("symbol") || "NVDA",
    n = Number(p.get("amount") || 10000);
  return {
    invalid:
      !stocks.some((x) => x.tic === s) ||
      !Number.isFinite(n) ||
      n < 1000 ||
      n > 50000,
    page: path || "/",
    symbol: stocks.some((x) => x.tic === s) ? s : "NVDA",
    amount: Number.isFinite(n) && n >= 1000 && n <= 50000 ? n : 10000,
  };
}
function readLedger(): Ledger {
  try {
    const x = JSON.parse(sessionStorage.getItem("ww-ledger-v1") || "null");
    if (
      x &&
      Array.isArray(x.lots) &&
      Array.isArray(x.history) &&
      x.lots.every(
        (l: Lot) =>
          Number.isFinite(l.units) &&
          l.units > 0 &&
          Number.isFinite(l.cost) &&
          l.cost >= 1000 &&
          l.cost <= 50000 &&
          stocks.some(
            (s) =>
              s.tic === l.symbol && s.versions.some((v) => v.iss === l.issuer),
          ),
      )
    )
      return x;
  } catch {}
  return { lots: [], history: [] };
}
function App() {
  const [state, setState] = useState(readLocation),
    [en, setEn] = useState(
      () => new URLSearchParams(location.search).get("lang") === "en",
    ),
    [ledger, setLedger] = useState<Ledger>(readLedger);
  const t = (z: string, e: string) => (en ? e : z);
  useEffect(() => {
    const fn = () => setState(readLocation());
    addEventListener("popstate", fn);
    addEventListener("hashchange", fn);
    return () => {
      removeEventListener("popstate", fn);
      removeEventListener("hashchange", fn);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = en ? "en" : "zh-CN";
    const u = new URL(location.href);
    u.searchParams.set("lang", en ? "en" : "zh");
    history.replaceState(null, "", u);
  }, [en]);
  useEffect(() => {
    try {
      sessionStorage.setItem("ww-ledger-v1", JSON.stringify(ledger));
    } catch {}
  }, [ledger]);
  const navigate = (
    page: string,
    symbol = state.symbol,
    amount = state.amount,
  ) => {
    history.pushState(null, "", `#${page}?symbol=${symbol}&amount=${amount}`);
    setState({ page, symbol, amount, invalid: false });
    window.scrollTo(0, 0);
  };
  const update = (symbol: string, amount: number) => {
    history.replaceState(
      null,
      "",
      `#${state.page}?symbol=${symbol}&amount=${amount}`,
    );
    setState({ ...state, symbol, amount, invalid: false });
  };
  return (
    <Language.Provider value={en}>
      <div className="site">
        <header>
          <a
            className="brand"
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
          >
            {t("哪里值得买", "Worthwhere")}
          </a>
          <nav aria-label={t("主导航", "Main navigation")}>
            {[
              ["/market", "市场观察", "Markets"],
              ["/trade", "比价与模拟", "Compare & simulate"],
              ["/agent", "开发者预览", "Developer preview"],
            ].map(([p, z, e]) => (
              <a
                key={p}
                href={`#${p}?symbol=${state.symbol}&amount=${state.amount}`}
                aria-current={state.page === p ? "page" : undefined}
                className={state.page === p ? "active" : ""}
                onClick={(ev) => {
                  ev.preventDefault();
                  navigate(p);
                }}
              >
                {t(z, e)}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <span className="badge demo">{t("快照演示", "Snapshot demo")}</span>
            <div className="language">
              <button
                aria-pressed={!en}
                className={!en ? "selected" : ""}
                onClick={() => setEn(false)}
              >
                中
              </button>
              <button
                aria-pressed={en}
                className={en ? "selected" : ""}
                onClick={() => setEn(true)}
              >
                EN
              </button>
            </div>
          </div>
        </header>
        {state.invalid && (
          <p role="alert" className="source-note">
            {t(
              "链接中的股票或预算无效，已恢复该项默认值。请重新选择。",
              "Invalid stock or budget in this link. Default values are shown; please choose again.",
            )}
          </p>
        )}
        {state.page === "/" ? (
          <Home {...state} en={en} update={update} navigate={navigate} />
        ) : state.page === "/market" ? (
          <Market {...state} update={update} navigate={navigate} />
        ) : state.page === "/trade" ? (
          <Trade
            {...state}
            update={update}
            ledger={ledger}
            setLedger={setLedger}
          />
        ) : state.page === "/agent" ? (
          <Agent {...state} update={update} />
        ) : (
          <main>
            <h1>404</h1>
            <button onClick={() => navigate("/")}>
              {t("返回首页", "Back home")}
            </button>
          </main>
        )}
        <footer>
          <span>Worthwhere · {t("比赛预览", "Competition preview")}</span>
          <span>
            {t(
              "本地模拟记录 · 无真实成交",
              "Local simulation records · No real execution",
            )}
          </span>
        </footer>
      </div>
    </Language.Provider>
  );
}
type PageProps = ReturnType<typeof readLocation> & {
  update: (s: string, a: number) => void;
};
type Nav = (p: string, s?: string, a?: number) => void;
function Source({ market = false }: { market?: boolean }) {
  const t = useT();
  return (
    <p className="source-note">
      {t("快照时间", "Snapshot time")} ·{" "}
      {(market ? raw.marketAsOf : snapshotTime)
        .replace("T", " ")
        .replace(/(\.\d+)?Z$/, "")}{" "}
      UTC ·{" "}
      {t(
        "交付样本，来源待独立核验",
        "Supplied samples; source verification pending",
      )}
    </p>
  );
}
function Issuer({ name }: { name: string }) {
  return (
    <span className="issuer">
      <i style={{ background: colors[name] }} />
      {name}
    </span>
  );
}
function reason(q: Ranked, t: ReturnType<typeof useT>) {
  return q.reason === "whitelist"
    ? t("样本标记为白名单限制", "Whitelist restriction in dataset")
    : q.reason === "no-exit"
      ? t("缺少有效卖价", "Missing valid sell estimate")
      : q.reason === "exit-loss"
        ? t("买卖价差超过 1%", "Buy/sell spread exceeds 1%")
        : q.reason === "deviation"
          ? t("偏离参考值超过 3%", "Reference deviation exceeds 3%")
          : q.reason === "no-reference"
            ? t("参考值缺失", "Missing reference")
            : t("符合演示筛选规则", "Passes demo filters");
}
function Budget({
  symbol,
  amount,
  update,
  onValid,
}: {
  symbol: string;
  amount: number;
  update: PageProps["update"];
  onValid?: (v: boolean) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(String(amount));
  useEffect(() => {
    setDraft(String(amount));
    onValid?.(true);
  }, [amount]);
  const n = Number(draft),
    valid =
      draft.trim() !== "" && Number.isFinite(n) && n >= 1000 && n <= 50000;
  return (
    <div className="budget">
      <label>
        {t("股票或 ETF", "Stock or ETF")}
        <select value={symbol} onChange={(e) => update(e.target.value, amount)}>
          {stocks.map((s) => (
            <option key={s.tic} value={s.tic}>
              {s.tic} · {t(s.cn, s.id)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("预算（USDC）", "Budget (USDC)")}
        <input
          type="number"
          min="1000"
          max="50000"
          step="any"
          value={draft}
          aria-invalid={!valid}
          aria-describedby="budget-help"
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value),
              ok =
                e.target.value.trim() !== "" &&
                Number.isFinite(n) &&
                n >= 1000 &&
                n <= 50000;
            onValid?.(ok);
            if (ok) update(symbol, n);
          }}
        />
      </label>
      <div className="chips">
        {[1000, 10000, 50000].map((n) => (
          <button
            key={n}
            aria-pressed={amount === n && valid}
            onClick={() => {
              setDraft(String(n));
              onValid?.(true);
              update(symbol, n);
            }}
          >
            {money(n, 0)}
          </button>
        ))}
      </div>
      <small id="budget-help" className={!valid ? "error" : ""}>
        {!valid
          ? t(
              "请输入 1,000 至 50,000；当前输入不生成订单。",
              "Enter 1,000–50,000. Orders are disabled for this input.",
            )
          : t(
              "样本只覆盖 1,000–50,000。其他金额需实时询价；区间内非样本金额使用插值估算。",
              "Samples cover 1,000–50,000. Intermediate amounts are interpolated; other amounts need live quotes.",
            )}
      </small>
    </div>
  );
}
function Conclusion({ symbol, amount }: { symbol: string; amount: number }) {
  const t = useT(),
    q = quoteStock(symbol, amount);
  return (
    <div className="decision">
      <small>{t("按演示规则筛选后的结果", "Result after demo filters")}</small>
      <h2>
        {q.best ? (
          <>
            <Issuer name={q.best.issuer} />{" "}
            <span>
              {t("估算数量最多", "has the highest estimated quantity")}
            </span>
          </>
        ) : (
          t("这组样本不足以给出候选", "No candidate from these samples")
        )}
      </h2>
      <p>
        {q.best && q.second
          ? t(
              `${q.best.issuer} 比 ${q.second.issuer} 多 ${(q.best.shares - q.second.shares).toFixed(4)} 单位；按样本参考值折合 ${money(q.gapUsd!)}。`,
              `${q.best.issuer} yields ${(q.best.shares - q.second.shares).toFixed(4)} more units than ${q.second.issuer}; ${money(q.gapUsd!)} at the sample reference value.`,
            )
          : t(
              "只有一个或没有可比较的候选，无法判断相对优势。",
              "Fewer than two candidates: no relative advantage can be established.",
            )}
      </p>
      <small>
        {t(
          "比较不同发行方的代币，不等同于直接持有股票；数量按样本换算，权益、兑换比例和准入条件仍需核验。未纳入额外费用。",
          "Compares issuer tokens, not direct stock ownership. Dataset quantity conversion, rights, redemption ratios and access terms require verification. Additional fees excluded.",
        )}
      </small>
    </div>
  );
}
function Home({
  symbol,
  amount,
  update,
  navigate,
  en,
}: PageProps & { navigate: Nav; en: boolean }) {
  const showArt = useDesktopArt();
  const t = useT(),
    q = quoteStock(symbol, amount),
    [valid, setValid] = useState(true);
  return (
    <main>
      <section className="hero revised-hero">
        <div className="hero-copy">
          <span className="eyebrow">
            {t("同一标的，不同发行方", "One underlying. Different issuers.")}
          </span>
          <h1>
            {t("同样的预算，", "Same budget.")}
            <br />
            {t("买到多少？", "How much do you get?")}
          </h1>
          <p className="intro">
            {t(
              "先比较买入数量，再检查卖价差和交易限制。用一笔预算，理解差别。",
              "Compare purchase quantities, sell-price gaps and restrictions. Start with one budget.",
            )}
          </p>
          <Budget {...{ symbol, amount, update }} onValid={setValid} />
          <div className="actions">
            <button
              className="primary"
              disabled={!valid}
              onClick={() => navigate("/trade")}
            >
              {t("查看比较结果", "Compare this budget")}
              <ArrowRight size={18} />
            </button>
            <button onClick={() => navigate("/market")}>
              {t("先看全部股票", "Explore all stocks")}
            </button>
          </div>
        </div>
        <div className="hero-result">
          {showArt && (
            <div className="hero-art" aria-hidden="true">
              <Suspense fallback={<div className="prism" />}>
                <Prism
                  rows={q.rows.filter((r) => r.eligible)}
                  completed
                  english={en}
                  cycle={0}
                />
              </Suspense>
            </div>
          )}
          <div className="card">
            {valid ? (
              <Conclusion {...{ symbol, amount }} />
            ) : (
              <p>
                {t(
                  "修正预算后查看结果。",
                  "Correct the budget to see results.",
                )}
              </p>
            )}
          </div>
        </div>
      </section>
      <Source />
      <section className="home-section">
        <div className="section-heading">
          <div>
            <h2>{t("先找到值得比较的标的", "Find a stock worth comparing")}</h2>
            <p>
              {t(
                "同一预算下，候选之间能差多少？从全部覆盖股票里挑选。",
                "How far apart are the candidates at this budget? Browse every covered stock.",
              )}
            </p>
          </div>
        </div>
        <StockTable
          {...{ symbol, amount }}
          select={(s) => navigate("/trade", s)}
        />
      </section>
      <section className="home-section two-grid">
        <div>
          <h2>
            {t(
              "便宜之外，还要看能否买、能否卖。",
              "Price is only part of the decision.",
            )}
          </h2>
          <p>
            {t(
              "不同发行方的代币有不同的准入和兑换条件。当前演示先展示样本中的价格差，再把限制和缺失信息放在同一张比较表里。",
              "Issuer tokens have different access and redemption conditions. The demo shows sample price differences alongside restrictions and missing information.",
            )}
          </p>
        </div>
        <div className="card">
          <h3>{t("这次演示可以做什么", "What you can try")}</h3>
          <p>
            {t(
              "调整预算、比较发行方、记录模拟买入，再从持仓中模拟卖出。每一步都保留样本时间和估算依据。",
              "Adjust a budget, compare issuers, record a simulated buy and sell an existing simulated lot. Sample times and estimation methods stay visible.",
            )}
          </p>
          <button onClick={() => navigate("/trade")}>
            {t("试一笔模拟交易", "Try a simulated order")}
          </button>
        </div>
      </section>
    </main>
  );
}
function StockTable({
  symbol,
  amount,
  select,
}: {
  symbol: string;
  amount: number;
  select: (s: string) => void;
}) {
  const t = useT(),
    format = useMoney(),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("volume");
  const rows = stocks
    .map((s) => {
      const q = quoteStock(s.tic, amount),
        ok = q.rows.filter((r) => r.eligible);
      return {
        s,
        q,
        count: ok.length,
        gap: ok.length > 1 ? (ok[0].shares - ok.at(-1)!.shares) * s.fair : null,
      };
    })
    .filter(({ s }) =>
      (s.tic + " " + s.cn + " " + s.id)
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "gap"
        ? (b.gap ?? -1) - (a.gap ?? -1)
        : sort === "symbol"
          ? a.s.tic.localeCompare(b.s.tic)
          : b.s.spotVolume - a.s.spotVolume,
    );
  return (
    <section>
      <div className="table-tools">
        <label>
          {t("搜索股票", "Search stocks")}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="NVDA, Apple…"
          />
        </label>
        <label>
          {t("排序", "Sort")}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="volume">
              {t("样本现货成交额", "Sample spot volume")}
            </option>
            <option value="gap">{t("候选差额", "Candidate difference")}</option>
            <option value="symbol">{t("股票代码", "Ticker")}</option>
          </select>
        </label>
        <small>
          {t(
            `预算 ${money(amount, 0)} · ${rows.length} 只标的`,
            `${money(amount, 0)} budget · ${rows.length} stocks`,
          )}
        </small>
      </div>
      <div className="card table-wrap stock-list">
        <table>
          <caption className="source-note">
            {t(
              "成交额为市场快照；候选差额为报价样本估算，两组时间不同。差额只比较通过演示筛选的发行方。",
              "Volume uses market samples; differences use quote estimates from a different timestamp. Only issuers passing demo filters are compared.",
            )}
          </caption>
          <thead>
            <tr>
              {[
                t("标的", "Stock"),
                t("24 小时现货成交额", "24h spot volume"),
                t("可比较 / 报价发行方", "Comparable / quoted issuers"),
                t("最大数量差的参考价值", "Largest quantity gap at reference"),
                t("查看", "Explore"),
              ].map((x) => (
                <th scope="col" key={x}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, count, q, gap }) => (
              <tr
                key={s.tic}
                className={symbol === s.tic ? "selected-row" : ""}
              >
                <td>
                  <b>{s.tic}</b>
                  <small>{t(s.cn, s.id)}</small>
                </td>
                <td data-label={t("现货成交额", "Spot volume")}>
                  {format(s.spotVolume)}
                </td>
                <td data-label={t("候选 / 报价", "Eligible / quoted")}>
                  {count} / {q.rows.length}
                </td>
                <td data-label={t("估算差额", "Estimated gap")}>
                  {gap === null ? t("不足两家", "Fewer than two") : money(gap)}
                  <small>
                    {gap !== null &&
                      t("样本参考价值", "Sample reference value")}
                  </small>
                </td>
                <td>
                  <button onClick={() => select(s.tic)}>
                    {t("查看", "Explore")}
                    <ArrowUpRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p role="status">
            {t(
              "没有匹配的股票，换一个名称或代码。",
              "No matching stocks. Try another name or ticker.",
            )}
          </p>
        )}
      </div>
    </section>
  );
}
function Market({
  symbol,
  amount,
  update,
  navigate,
}: PageProps & { navigate: Nav }) {
  const t = useT(),
    format = useMoney(),
    [detail, setDetail] = useState(false);
  const volume = stocks.reduce((n, s) => n + s.spotVolume, 0);
  return (
    <main className="market">
      <span className="eyebrow">
        {t("覆盖样本总览", "Covered sample overview")}
      </span>
      <h1>
        {t("先看市场，再看一只股票。", "The market first. Then a stock.")}
      </h1>
      <p>
        {t(
          "查看覆盖标的的成交活跃度，带着同一预算比较发行方。",
          "Explore activity across covered stocks, then compare issuers at the same budget.",
        )}
      </p>
      <div className="summary-strip">
        <span>
          <b>{stocks.length}</b> {t("只覆盖标的", "covered stocks")}
        </span>
        <span>
          <b>{format(volume)}</b>{" "}
          {t("样本 24 小时现货成交额", "sample 24h spot volume")}
        </span>
        <span>
          {t(
            "覆盖范围：交付样本中的股票与 ETF",
            "Coverage: stocks and ETFs in the supplied dataset",
          )}
        </span>
      </div>
      <Source market />
      <label className="inline-budget">
        {t("比较预算", "Comparison budget")}
        <select
          value={amount}
          onChange={(e) => update(symbol, +e.target.value)}
        >
          {[
            1000,
            10000,
            50000,
            ...(![1000, 10000, 50000].includes(amount) ? [amount] : []),
          ].map((a) => (
            <option key={a} value={a}>
              {money(a, 0)}
            </option>
          ))}
        </select>
      </label>
      <StockTable
        {...{ symbol, amount }}
        select={(s) => {
          update(s, amount);
          setDetail(true);
          setTimeout(
            () =>
              document
                .getElementById("stock-detail")
                ?.scrollIntoView({ behavior: "smooth", block: "start" }),
            0,
          );
        }}
      />
      {detail && (
        <section id="stock-detail" className="home-section">
          <div className="section-heading">
            <h2>
              {symbol} · {t("场所样本", "Venue samples")}
            </h2>
            <button
              className="primary"
              onClick={() => navigate("/trade", symbol)}
            >
              {t("比较发行方", "Compare issuers")}
              <ArrowRight size={16} />
            </button>
          </div>
          <VenueTable symbol={symbol} />
        </section>
      )}
      <Source />
    </main>
  );
}
function VenueTable({ symbol }: { symbol: string }) {
  const t = useT(),
    format = useMoney(),
    s = stocks.find((x) => x.tic === symbol)!;
  return (
    <section className="card table-wrap">
      <p>
        {t(
          "最新成交价用于观察场所差异，不能据此执行套利。缺少交易对标识的重复记录保留为独立样本，不相加。",
          "Last trade prices show venue differences, not executable arbitrage. Repeated records without pair identifiers remain separate samples and are not added together.",
        )}
      </p>
      <Source market />
      <table>
        <thead>
          <tr>
            {[
              t("记录 / 场所", "Record / venue"),
              t("发行方", "Issuer"),
              t("最新成交价", "Last trade"),
              t("24 小时成交额", "24h volume"),
              t("交易对标识", "Pair identifier"),
            ].map((x) => (
              <th scope="col" key={x}>
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.venues.map((v, i) => (
            <tr key={i}>
              <td>
                <small>
                  #{i + 1} ·{" "}
                  {v.type === "cex"
                    ? t("中心化交易所", "Centralized exchange")
                    : v.chain}
                </small>
                {v.venue}
              </td>
              <td>{v.issuer}</td>
              <td>{money(v.px, 3)}</td>
              <td>{format(v.vol)}</td>
              <td>{t("样本未提供", "Not supplied")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    t = useT();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.focus();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab") {
        const nodes = ref.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,a[href],select",
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = old;
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className="card modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-heading">
          <h2 id="dialog-title">{title}</h2>
          <button aria-label={t("关闭", "Close")} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Trade({
  symbol,
  amount,
  update,
  ledger,
  setLedger,
}: PageProps & {
  ledger: Ledger;
  setLedger: React.Dispatch<React.SetStateAction<Ledger>>;
}) {
  const t = useT(),
    q = quoteStock(symbol, amount);
  const [selected, setSelected] = useState(""),
    [valid, setValid] = useState(true),
    [order, setOrder] = useState<{
      row: Ranked;
      symbol: string;
      amount: number;
    } | null>(null),
    [sell, setSell] = useState<Lot | null>(null),
    [notice, setNotice] = useState("");
  const chosen =
    q.rows.find((r) => r.issuer === selected && r.eligible) || q.best;
  useEffect(() => {
    setOrder(null);
    setNotice("");
  }, [symbol, amount, selected]);
  function executeBuy() {
    if (!order || !valid) return;
    setLedger((old) => buyLot(old, order.symbol, order.row));
    setNotice(
      t(
        `已记录模拟买入：${order.symbol} · ${order.row.issuer} · ${order.row.shares.toFixed(4)} 单位。`,
        `Simulated buy recorded: ${order.symbol} · ${order.row.issuer} · ${order.row.shares.toFixed(4)} units.`,
      ),
    );
    setOrder(null);
  }
  function sellPrice(lot: Lot) {
    const v = stocks
      .find((s) => s.tic === lot.symbol)
      ?.versions.find((v) => v.iss === lot.issuer);
    return v ? interpolate(v.sell, lot.cost) : null;
  }
  return (
    <main className="trade-page">
      <div className="page-intro">
        <span className="eyebrow">
          {t("比较 → 选择 → 确认模拟", "Compare → Choose → Confirm simulation")}
        </span>
        <h1>
          {t("每一笔，先看清差别。", "See the difference before you decide.")}
        </h1>
        <Source />
      </div>
      <div className="trade-layout">
        <aside>
          <section className="card order-card">
            <h3>{t("设置这一笔", "Set your order")}</h3>
            <Budget {...{ symbol, amount, update }} onValid={setValid} />
          </section>
        </aside>
        <div className="trade-content">
          <section className="card">
            {valid ? (
              <Conclusion {...{ symbol, amount }} />
            ) : (
              <p role="alert">
                {t(
                  "预算无效，请先修正输入。",
                  "Invalid budget. Correct the input first.",
                )}
              </p>
            )}
          </section>
          <section className="card table-wrap issuer-list">
            <h3>{t("选择发行方", "Choose an issuer")}</h3>
            <p className="source-note">
              {t(
                "“可选择”仅代表通过演示筛选。白名单、卖价缺失、买卖价差 >1% 或参考偏离 >3% 的样本不参与推荐。",
                "Selectable means passing demo filters only. Whitelist restrictions, missing sell prices, spreads >1% or reference deviation >3% exclude a sample.",
              )}
            </p>
            <table>
              <thead>
                <tr>
                  {[
                    t("发行方 / 代币", "Issuer / token"),
                    t("估算数量", "Estimated units"),
                    t("相对第一候选", "Versus first candidate"),
                    t("买卖价差估算", "Buy/sell spread estimate"),
                    t("选择", "Select"),
                  ].map((x) => (
                    <th scope="col" key={x}>
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.rows.map((row) => (
                  <tr
                    key={row.issuer}
                    className={
                      chosen?.issuer === row.issuer ? "selected-row" : ""
                    }
                  >
                    <td>
                      <Issuer name={row.issuer} />
                      <small>
                        {
                          q.stock.versions.find((v) => v.iss === row.issuer)
                            ?.sym
                        }
                      </small>
                      <small>{reason(row, t)}</small>
                    </td>
                    <td data-label={t("估算数量", "Estimated units")}>
                      {valid ? row.shares.toFixed(4) : "—"}
                    </td>
                    <td
                      data-label={t("与第一候选差额", "Gap to first candidate")}
                    >
                      {!valid || !row.eligible
                        ? t("不参与比较", "Not compared")
                        : row.issuer === q.best?.issuer
                          ? t("数量最多", "Highest quantity")
                          : money((q.best!.shares - row.shares) * q.stock.fair)}
                      <small>
                        {row.eligible &&
                          t("按样本参考值折算", "At sample reference value")}
                      </small>
                    </td>
                    <td data-label={t("买卖价差", "Buy/sell spread")}>
                      {row.roundTripPct === null
                        ? "—"
                        : row.roundTripPct.toFixed(2) + "%"}
                      <small>
                        {t(
                          "非同数量往返实测",
                          "Not a same-size round-trip quote",
                        )}
                      </small>
                    </td>
                    <td>
                      <button
                        disabled={!valid || !row.eligible}
                        aria-pressed={chosen?.issuer === row.issuer}
                        onClick={() => setSelected(row.issuer)}
                      >
                        {chosen?.issuer === row.issuer ? (
                          <>
                            <Check size={14} />
                            {t("已选择", "Selected")}
                          </>
                        ) : (
                          t("选择", "Select")
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {q.rows.length === 0 && (
              <p>{t("此金额没有可用样本。", "No samples for this amount.")}</p>
            )}
          </section>
          <section className="card order-summary">
            <div>
              <small>{t("当前选择", "Your selection")}</small>
              <h3>
                {chosen
                  ? `${symbol} · ${chosen.issuer}`
                  : t("暂无候选", "No candidate")}
              </h3>
              <p>
                {valid && chosen
                  ? t(
                      `预算 ${money(amount)} USDC，估算 ${chosen.shares.toFixed(4)} 单位。`,
                      `${money(amount)} USDC budget; ${chosen.shares.toFixed(4)} estimated units.`,
                    )
                  : t(
                      "修正预算或选择其他标的。",
                      "Correct the budget or try another stock.",
                    )}
              </p>
              <small>
                {t(
                  "费用明细未提供；这里记录演示持仓，不连接钱包。",
                  "Fee details unavailable. Records a demo holding; no wallet connection.",
                )}
              </small>
            </div>
            <button
              className="primary"
              disabled={!valid || !chosen}
              onClick={() =>
                chosen && setOrder({ row: chosen, symbol, amount })
              }
            >
              {t("检查模拟订单", "Review simulated order")}
              <ArrowRight size={16} />
            </button>
          </section>
          {notice && (
            <p className="card receipt" role="status">
              {notice}
            </p>
          )}
          <details className="card">
            <summary>
              {t(
                "查看估算方法与代币地址",
                "Estimation method and token addresses",
              )}
            </summary>
            <p>
              {t(
                "买价和卖价分别来自 1,000 / 10,000 / 50,000 USDC 三档样本。中间金额按金额对数插值。数量 = 预算 ÷ 买价；买卖价差 = 1 − 卖价 ÷ 买价。参考值是交付数据字段，并非经过核验的股票公允价值。",
                "Buy and sell prices use 1,000 / 10,000 / 50,000 USDC samples. Intermediate amounts use log-size interpolation. Units = budget / buy price; spread = 1 − sell / buy. The supplied reference is not verified equity fair value.",
              )}
            </p>
            {q.rows.map((r) => (
              <p key={r.mint}>
                <Issuer name={r.issuer} />{" "}
                <a
                  className="address-link"
                  href={"https://solscan.io/token/" + r.mint}
                  target="_blank"
                  rel="noreferrer"
                >
                  {r.mint} ↗
                </a>
              </p>
            ))}
          </details>
        </div>
      </div>
      <section className="home-section">
        <h2>{t("本次会话的模拟持仓", "Simulated holdings in this session")}</h2>
        <p>
          {t(
            "买入后才能卖出。本演示按每笔买入的原预算匹配卖价样本，只支持整笔卖出；记录保存在当前浏览器标签页。",
            "Buy before selling. Each lot uses the sell sample at its original budget and can only be sold in full. Records are stored in this browser tab.",
          )}
        </p>
        <div className="card table-wrap">
          {ledger.lots.length === 0 ? (
            <p>
              {t(
                "还没有模拟持仓。完成上方模拟买入后会显示在这里。",
                "No simulated holdings yet. Complete a simulated buy above.",
              )}
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  {[
                    t("标的 / 发行方", "Stock / issuer"),
                    t("数量", "Units"),
                    t("模拟成本", "Simulated cost"),
                    t("预计卖回", "Estimated proceeds"),
                    t("操作", "Action"),
                  ].map((x) => (
                    <th scope="col" key={x}>
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ledger.lots.map((l) => {
                  const px = sellPrice(l);
                  return (
                    <tr key={l.id}>
                      <td>
                        {l.symbol}
                        <small>{l.issuer}</small>
                      </td>
                      <td>{l.units.toFixed(4)}</td>
                      <td>{money(l.cost)}</td>
                      <td>
                        {px === null
                          ? t("样本缺失", "Missing sample")
                          : money(l.units * px)}
                      </td>
                      <td>
                        <button
                          disabled={px === null}
                          onClick={() => setSell(l)}
                        >
                          {t("模拟卖出整笔", "Simulate full sale")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <details className="card">
          <summary>
            {t(
              `模拟记录（${ledger.history.length}）`,
              `Simulation history (${ledger.history.length})`,
            )}
          </summary>
          {ledger.history.map((h) => (
            <p key={h.id}>
              {h.symbol} · {h.issuer} ·{" "}
              {h.side === "buy" ? t("买入", "Buy") : t("卖出", "Sell")} ·{" "}
              {h.units.toFixed(4)} · {money(h.cash)} USDC{" "}
              <small>{h.time}</small>
            </p>
          ))}
        </details>
      </section>
      {order && (
        <Dialog
          title={t("确认模拟买入", "Confirm simulated buy")}
          onClose={() => setOrder(null)}
        >
          <dl className="order-facts">
            <dt>{t("标的 / 发行方", "Stock / issuer")}</dt>
            <dd>
              {order.symbol} · {order.row.issuer}
            </dd>
            <dt>{t("模拟支出", "Simulated spend")}</dt>
            <dd>{money(order.amount)} USDC</dd>
            <dt>{t("估算数量", "Estimated units")}</dt>
            <dd>{order.row.shares.toFixed(4)}</dd>
            <dt>{t("额外费用", "Additional fees")}</dt>
            <dd>{t("未知，未计入", "Unknown, excluded")}</dd>
          </dl>
          <Source />
          <button className="primary full" onClick={executeBuy}>
            {t("确认，记入模拟持仓", "Confirm simulated buy")}
          </button>
        </Dialog>
      )}
      {sell && (
        <Dialog
          title={t("确认模拟卖出", "Confirm simulated sale")}
          onClose={() => setSell(null)}
        >
          <p>
            {sell.symbol} · {sell.issuer} · {sell.units.toFixed(4)}{" "}
            {t("单位", "units")}
          </p>
          <h3>
            {t("估算卖回", "Estimated proceeds")}{" "}
            {money(sell.units * (sellPrice(sell) ?? 0))} USDC
          </h3>
          <p>
            {t(
              "按原买入预算档位的卖价估算，未计额外费用，也没有请求实时卖出报价。",
              "Uses the sell estimate at the original purchase budget. Additional fees excluded; no live sell quote requested.",
            )}
          </p>
          <button
            className="primary full"
            onClick={() => {
              const px = sellPrice(sell);
              if (px === null) return;
              setLedger((old) => sellLot(old, sell.id, px));
              setNotice(
                t(
                  "模拟卖出已记录，持仓已扣除。",
                  "Simulated sale recorded; holding removed.",
                ),
              );
              setSell(null);
            }}
          >
            {t("确认模拟卖出", "Confirm simulated sale")}
          </button>
        </Dialog>
      )}
    </main>
  );
}
function Agent({ symbol, amount, update }: PageProps) {
  const t = useT(),
    [output, setOutput] = useState<string | null>(null),
    [valid, setValid] = useState(true);
  useEffect(() => setOutput(null), [symbol, amount]);
  return (
    <main className="agent-page">
      <span className="eyebrow">{t("开发者预览", "Developer preview")}</span>
      <h1>{t("先检查结构化结果。", "Inspect the structured result.")}</h1>
      <p>
        {t(
          "这里直接运行浏览器内的快照计算。线上 API、x402 付款和可签名交易尚未接入。",
          "This runs snapshot calculations in your browser. A hosted API, x402 payments and signable transactions are not connected.",
        )}
      </p>
      <div className="two-grid">
        <section className="card">
          <Budget
            {...{ symbol, amount, update }}
            onValid={(v) => {
              setValid(v);
              if (!v) setOutput(null);
            }}
          />
          <button
            className="primary"
            disabled={!valid}
            onClick={() => {
              const q = quoteStock(symbol, amount);
              setOutput(
                JSON.stringify(
                  {
                    mode: "snapshot-estimate",
                    sourceVerified: false,
                    asOf: snapshotTime,
                    symbol,
                    amountUsdc: amount,
                    feesIncluded: false,
                    best: q.best?.issuer ?? null,
                    rows: q.rows,
                    transaction: null,
                  },
                  null,
                  2,
                ),
              );
            }}
          >
            {t("生成本地示例", "Generate local example")}
          </button>
          <Source />
        </section>
        <section className="card">
          <h3>{t("结构化结果", "Structured result")}</h3>
          <pre aria-live="polite">
            {output ||
              t(
                "选择标的和预算后生成示例。",
                "Choose a stock and budget, then generate an example.",
              )}
          </pre>
        </section>
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
