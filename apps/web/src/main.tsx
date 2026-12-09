import React, { useEffect, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Wallet } from "lucide-react";
import { useMotion } from "./useMotion";
import { Lang, initialLanguage, useRoute, useScrollMemory, go, Dialog } from "./core";
import { MarketCtx, useMarketData } from "./marketData";
import Home from "./Home";
import "./tokens.css";
import "./styles.css";

const Trade = lazy(() => import("./Trade"));
const Market = lazy(() => import("./Market"));
const Agent = lazy(() => import("./Agent"));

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
        <div className="site">
          <header>
            <a className="brand" href="#/" onClick={(e) => (e.preventDefault(), go("/"))}>
              {english ? "Worthwhere" : (
                <>
                  哪里值得买 <span>Worthwhere</span>
                </>
              )}
            </a>
            <nav>
              {[
                ["/trade", "比价交易", "Compare & trade"],
                ["/market", "全市场看板", "Market dashboard"],
                ["/agent", "接入 AI Agent", "For AI agents"],
              ].map(([to, z, e]) => (
                <a href={"#" + to} className={page === to ? "active" : ""} aria-current={page === to ? "page" : undefined} onClick={(ev) => (ev.preventDefault(), go(to))} key={to}>
                  {tx(z, e)}
                </a>
              ))}
            </nav>
            <div className="header-actions">
              <span className="badge demo">{tx("模拟交易", "Simulated")}</span>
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
            <span>{tx("报价来自 Jupiter，市场数据来自 CoinGecko。现在是模拟交易，不动用任何资金。", "Quotes from Jupiter, market data from CoinGecko. Trading is simulated; no funds move.")}</span>
          </footer>
        </div>
        {wallet && (
          <Dialog title={tx("现在是模拟交易", "Trading is simulated")} onClose={() => setWallet(false)}>
            <Wallet />
            <h2>{tx("现在是模拟交易", "Trading is simulated")}</h2>
            <p>
              {tx(
                "这个版本还没有接入真实网络，不会连接你的钱包，也不会动用任何资金。报价是实时的，下单是模拟的。",
                "This version is not connected to the live network. It will not connect your wallet or move any funds. Quotes are live; orders are simulated.",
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
