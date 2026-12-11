import React, { useContext, useEffect, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Wallet, ArrowLeftRight, LayoutGrid, PieChart, Bot } from "lucide-react";
import { useMotion } from "./useMotion";
import { Lang, initialLanguage, useRoute, useScrollMemory, go, Dialog, Delta } from "./core";
import { MarketCtx, useMarketData, useMarket } from "./marketData";
import Home from "./Home";
import "./tokens.css";
import "./styles.css";

const Trade = lazy(() => import("./Trade"));
const Market = lazy(() => import("./Market"));
const Agent = lazy(() => import("./Agent"));
const Portfolio = lazy(() => import("./Portfolio"));

function App() {
  const [english, setEnglish] = useState(initialLanguage);
  const [wallet, setWallet] = useState(false);
  const route = useRoute();
  const market = useMarketData();
  useMotion(route.path);
  useScrollMemory();
  useEffect(() => {
    document.documentElement.lang = english ? "en" : "zh-CN";
    const url = new URL(location.href);
    url.searchParams.set("lang", english ? "en" : "zh");
    history.replaceState(history.state, "", url);
    document.title = english ? "Worthwhere · Compare tokenized US stocks on Solana" : "哪里值得买 · 链上美股比价";
    try {
      localStorage.setItem("ww-lang", english ? "en" : "zh");
    } catch {}
  }, [english]);
  const tx = (zh: string, en: string) => (english ? en : zh);
  const page = route.path;
  return (
    <Lang.Provider value={english}>
      <MarketCtx.Provider value={market}>
        <Ticker />
        <div className="site">
          <header>
            <a className="brand" href="#/" onClick={(e) => (e.preventDefault(), go("/"))}>
              <svg className="brand-mark" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <defs><linearGradient id="bm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#25B193" /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#F0525B" /></linearGradient></defs>
                <path d="M13 3 L23.5 21.5 H2.5 Z" fill="none" stroke="url(#bm)" strokeWidth="2.2" strokeLinejoin="round" />
                <path d="M13 9.5 L18 18.5 H8 Z" fill="url(#bm)" opacity=".55" />
              </svg>
              {english ? "Worthwhere" : (
                <>
                  哪里值得买 <span>Worthwhere</span>
                </>
              )}
            </a>
            <span className="sim-chip" title={tx("比赛版只做模拟交易，不动用任何资金", "Contest build: simulated trades, no funds move")}><i />{tx("模拟交易", "Simulated")}</span>
            <nav>
              {([
                ["/trade", "比价交易", "Compare & trade", ArrowLeftRight],
                ["/market", "Solana 看板", "Solana board", LayoutGrid],
                ["/portfolio", "模拟持仓", "Portfolio", PieChart],
                ["/agent", "接入 AI Agent", "For AI agents", Bot],
              ] as const).map(([to, z, e, Icon]) => (
                <a href={"#" + to} className={page === to ? "active" : ""} aria-current={page === to ? "page" : undefined} onClick={(ev) => (ev.preventDefault(), go(to))} key={to}>
                  <Icon size={15} strokeWidth={2} aria-hidden="true" />
                  {tx(z, e)}
                </a>
              ))}
            </nav>
            <div className="header-actions">
              <div className="language" role="group" aria-label="Language">
                <button className={!english ? "selected" : ""} aria-pressed={!english} onClick={() => setEnglish(false)}>
                  中
                </button>
                <button className={english ? "selected" : ""} aria-pressed={english} onClick={() => setEnglish(true)}>
                  EN
                </button>
              </div>
              <button className="primary wallet" onClick={() => setWallet(true)}>
                <Wallet size={16} />
                {tx("连接钱包", "Connect wallet")}
              </button>
            </div>
          </header>
          <Suspense fallback={<main className="loading-page" />}>
            {page === "/" ? (
              <Home />
            ) : page === "/trade" ? (
              <Trade route={route} />
            ) : page === "/market" ? (
              <Market route={route} />
            ) : page === "/portfolio" ? (
              <Portfolio />
            ) : page === "/agent" ? (
              <Agent />
            ) : (
              <section className="card notfound">
                <h1>404</h1>
                <p>{tx("这个页面不存在", "This page does not exist")}</p>
                <button onClick={() => go("/")}>{tx("回到首页", "Back to home")}</button>
              </section>
            )}
          </Suspense>
          <footer>
            <span>{tx("哪里值得买 Worthwhere", "Worthwhere")}</span>
            <span>{tx("报价来自 Jupiter，美股价格来自 trade.xyz 与 Yahoo，市场数据来自 CoinGecko。为了参赛只做模拟交易，不动用任何资金。", "Quotes from Jupiter, stock prices from trade.xyz and Yahoo, market data from CoinGecko. Simulated for the contest; no funds move.")}</span>
          </footer>
        </div>
        {wallet && (
          <Dialog title={tx("现在是模拟交易", "Trading is simulated")} onClose={() => setWallet(false)}>
            <Wallet />
            <h2>{tx("现在是模拟交易", "Trading is simulated")}</h2>
            <p>
              {tx(
                "为了参赛，这一版只做模拟交易，不会连接你的钱包，也不会动用任何资金。报价和推荐都是实时、真实的；正式版接上 Solana 钱包，就能按同样的推荐直接在 Jupiter 成交。",
                "For the contest this build only simulates: it won't connect your wallet or move funds. Quotes and picks are live and real; a version with a Solana wallet would fill the same picks on Jupiter.",
              )}
            </p>
            <button className="primary" onClick={() => setWallet(false)}>
              {tx("知道了", "Got it")}
            </button>
          </Dialog>
        )}
      </MarketCtx.Provider>
    </Lang.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

/** A slow tape of the tracked stocks' deepest Solana token: price, 24h move and the gap to the real stock. Pauses on hover. */
function Ticker() {
  const m = useMarket(), en = useContext(Lang);
  if (m.settled === false) return <div className="ticker" aria-hidden="true" />;
  const items = m.stocks.flatMap((s) => {
    const v = [...s.versions].filter((x) => x.px && x.px > 0).sort((a, b) => Number(!!b.spark) - Number(!!a.spark) || (b.vol24 ?? 0) - (a.vol24 ?? 0))[0];
    if (!v) return [];
    const prem = s.stock?.px ? (v.px! / s.stock.px - 1) * 100 : null;
    return [{ tic: s.tic, sym: v.sym, px: v.px!, chg: v.chg24 ?? null, prem }];
  });
  if (!items.length) return <div className="ticker" aria-hidden="true" />;
  const one = items.map((x) => (
    <a key={x.sym} href={"#/trade?symbol=" + x.tic} onClick={(e) => (e.preventDefault(), go("/trade", { symbol: x.tic, amount: 10000 }))}>
      <b className="num">{x.sym}</b>
      <span className="num">${x.px.toFixed(2)}</span>
      <Delta v={x.chg} />
      {x.prem != null && <small className="num">{en ? "vs stock " : "比正股 "}{x.prem > 0 ? "+" : "−"}{Math.abs(x.prem).toFixed(2)}%</small>}
    </a>
  ));
  return (
    <div className="ticker" role="region" aria-label={en ? "Solana stock tokens, last 24h" : "Solana 美股代币行情"}>
      <div className="ticker-track">{one}<span aria-hidden="true" className="ticker-dup">{one}</span></div>
    </div>
  );
}
