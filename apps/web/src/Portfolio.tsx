import React, { useContext, useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { assertUnitsTradable } from "../../../packages/quotes/src/index";
import { Lang, useTx, cash, usd, tokens, ago, useNow, go, IssuerMark, StockMark } from "./core";
import { useMarket, findStock } from "./marketData";
import { useHoldings, quoteSell, failReason, type FailReason } from "./live";
import { failText } from "./verdicts";

type Value = { k: "loading" } | { k: "ok"; usd: number; at: number } | { k: "failed"; why: FailReason };

/**
 * The simulated portfolio. Each holding is valued at what selling all of it right now would return,
 * from a live Jupiter sell quote: that already counts the cost of getting out.
 */
export default function Portfolio() {
  const tx = useTx(), en = useContext(Lang), m = useMarket(), now = useNow(5000);
  const holdings = useHoldings();
  const [values, setValues] = useState<Record<string, Value>>({});
  const [nonce, setNonce] = useState(0);
  const key = holdings.map((h) => `${h.id}:${h.tokens}`).join("|");

  useEffect(() => {
    let off = false;
    setValues(Object.fromEntries(holdings.map((h) => [h.id, { k: "loading" } as Value])));
    holdings.forEach((h, i) => {
      setTimeout(async () => {
        try {
          assertUnitsTradable(h.units!);
          const r = await quoteSell({ iss: h.issuer, mint: h.mint, dec: h.dec, units: h.units }, h.tokens, { timeoutMs: 6000 });
          if (!off) setValues((v) => ({ ...v, [h.id]: { k: "ok", usd: r.usd, at: Date.now() } }));
        } catch (e) {
          if (!off) setValues((v) => ({ ...v, [h.id]: { k: "failed", why: failReason(e) } }));
        }
      }, i * 350);
    });
    return () => { off = true; };
  }, [key, nonce]);

  const cost = holdings.reduce((a, h) => a + h.cost, 0);
  const valued = holdings.filter((h) => values[h.id]?.k === "ok");
  const worth = valued.reduce((a, h) => a + (values[h.id] as { usd: number }).usd, 0);
  const valuedCost = valued.reduce((a, h) => a + h.cost, 0);
  const edge = holdings.reduce((a, h) => a + (h.edgeUsd ?? 0), 0);
  const allIn = valued.length === holdings.length && holdings.length > 0;
  const pnl = worth - valuedCost;
  const loading = holdings.some((h) => values[h.id]?.k === "loading");

  return (
    <main className="portfolio">
      <section className="portfolio-head">
        <div>
          <h1>{tx("我的模拟持仓", "My simulated portfolio")}</h1>
          <p className="intro">
            {tx(
              "每一笔都按下单那一刻的真实报价记账，现在值多少，按“马上全部卖掉能拿回多少”实时计算，卖出成本已经扣掉。",
              "Every buy is booked at the real quote of that moment. Value is what selling everything right now would return, from live quotes, after the cost of getting out.",
            )}
          </p>
        </div>
        <aside className="sim-note">
          <b>{tx("为什么是模拟", "Why simulated")}</b>
          <p>{tx(
            "为了参赛，这一版只做模拟交易：不连钱包、不动用资金。报价和推荐都是真的，正式版接上 Solana 钱包，就能按同样的推荐直接在 Jupiter 成交。",
            "For the contest this build only simulates: no wallet, no funds. Quotes and picks are real; a version with a Solana wallet connected would fill the same picks on Jupiter.",
          )}</p>
        </aside>
      </section>

      {holdings.length === 0 ? (
        <section className="card portfolio-empty">
          <h2>{tx("还没有模拟持仓", "No simulated holdings yet")}</h2>
          <p>{tx("去比一笔价，按推荐模拟买入，它就会出现在这里。", "Compare a trade and make a simulated buy; it shows up here.")}</p>
          <button className="primary" onClick={() => go("/trade")}>{tx("去比价", "Compare now")}</button>
        </section>
      ) : (
        <>
          <section className="portfolio-sum">
            <p><span>{tx("投入", "Put in")}</span><b className="num">{cash(cost, 2)}</b></p>
            <p><span>{tx("现在值", "Worth now")}</span><b className="num">{allIn ? cash(worth, 2) : loading ? "…" : "—"}</b></p>
            <p><span>{tx("盈亏", "Gain / loss")}</span><b className={"num " + (allIn ? (pnl >= 0 ? "up" : "down") : "")}>{allIn ? `${pnl >= 0 ? "+" : "−"}${cash(Math.abs(pnl), 2)}` : loading ? "…" : "—"}</b></p>
            <p className="edge"><span>{tx("选对发行方，多拿到", "Extra from picking right")}</span><b className="num">{usd(edge)}</b></p>
          </section>
          <section className="card portfolio-list">
            <div className="section-heading">
              <h2>{tx("持仓明细", "Holdings")}</h2>
              <button className="text-link" onClick={() => setNonce((n) => n + 1)} disabled={loading}><RotateCw size={14} /> {tx("重新估值", "Revalue")}</button>
            </div>
            <div className="table-wrap">
              <table className="holdings">
                <thead>
                  <tr>
                    <th>{tx("股票", "Stock")}</th>
                    <th className="n">{tx("数量", "Tokens")}</th>
                    <th className="n">{tx("投入", "Cost")}</th>
                    <th className="n">{tx("现在卖掉能拿回", "Sell now for")}</th>
                    <th className="n">{tx("盈亏", "Gain / loss")}</th>
                    <th>{tx("当初选对多拿", "Picked right")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h) => {
                    const s = findStock(m, h.symbol);
                    const v = values[h.id];
                    const diff = v?.k === "ok" ? v.usd - h.cost : null;
                    return (
                      <tr key={h.id}>
                        <th scope="row">
                          <span className="holding-name">
                            <StockMark tic={h.symbol} size={28} />
                            <span><span><b>{h.symbol}</b> {en ? s.en : s.cn}</span><small><IssuerMark issuer={h.issuer} size={16} /> {h.issuer}，{ago(h.at, en, now)}{tx("买入", " bought")}</small></span>
                          </span>
                        </th>
                        <td className="n num">{tokens(h.tokens)}</td>
                        <td className="n num">{cash(h.cost, 2)}</td>
                        <td className="n num">{!v || v.k === "loading" ? tx("询价中", "Quoting") : v.k === "ok" ? cash(v.usd, 2) : <small className="warn">{failText(v.why, tx)}</small>}</td>
                        <td className={"n num " + (diff == null ? "" : diff >= 0 ? "up" : "down")}>{diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${cash(Math.abs(diff), 2)}${tx("（", " (")}${diff >= 0 ? "+" : "−"}${Math.abs((diff / h.cost) * 100).toFixed(2)}%${tx("）", ")")}`}</td>
                        <td>{h.edgeUsd == null ? "—" : h.edgeUsd >= 0.005 ? tx(`比 ${h.worstIssuer ?? "最差的一家"} 多 ${usd(h.edgeUsd)}`, `${usd(h.edgeUsd)} more than ${h.worstIssuer ?? "the worst"}`) : tx("几家差不多", "All close")}</td>
                        <td><button className="small" onClick={() => go("/trade", { side: "sell", symbol: h.symbol })}>{tx("卖出", "Sell")}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="source">
              {tx(
                "盈亏里已经含了买卖的来回成本，所以刚买完通常是小幅亏损，这是正常的。持仓只存在这台设备的浏览器里。",
                "Gain/loss includes the round-trip cost, so a fresh buy usually shows a small loss. Holdings live only in this browser.",
              )}
            </p>
          </section>
        </>
      )}
    </main>
  );
}
