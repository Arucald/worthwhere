import React, { useState } from "react";
import { useTx, cash, tokens, issuerVar, IssuerMark } from "./core";
import { useMarket } from "./marketData";
import { StockPicker, AmountPicker } from "./pickers";
import { compare, type CompareResult } from "../../../packages/agent/compare";

const REPO = "https://github.com/Arucald/worthwhere";
const QUOTES_URL = "https://arucald.github.io/worthwhere/data/quotes.json";

/** Plain JSON, with the best and avoid blocks picked out in colour. */
function JsonView({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  const lines = text.split("\n");
  let zone: "" | "best" | "avoid" = "";
  return (
    <pre className="ag-json">
      {lines.map((l, i) => {
        if (/^  "best": \{/.test(l)) zone = "best";
        else if (/^  "avoid": \{/.test(l)) zone = "avoid";
        const cls = zone;
        if (zone && /^  \},?$/.test(l)) zone = "";
        return <span key={i} className={cls}>{l + "\n"}</span>;
      })}
    </pre>
  );
}

const venueCn = (v: string) => v === "Jupiter market makers" ? "Jupiter 做市商" : v === "Jupiter routing" ? "Jupiter 聚合" : v;

export default function Agent() {
  const tx = useTx(), m = useMarket();
  const [symbol, setSymbol] = useState("AAPL"),
    [amount, setAmount] = useState(10000),
    [busy, setBusy] = useState(false),
    [res, setRes] = useState<CompareResult | null>(null),
    [err, setErr] = useState(""),
    [tab, setTab] = useState<"mcp" | "ts" | "http" | "cli">("mcp");
  const tokensCount = m.stocks.reduce((n, s) => n + s.versions.filter((v) => v.iss !== "Securitize").length, 0);

  async function run() {
    setBusy(true); setErr(""); setRes(null);
    try {
      // The very same function the MCP tool runs, asked from this page against live Jupiter quotes.
      setRes(await compare(symbol, amount, { market: m as any }));
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  const snippets: Record<typeof tab, { title: string; body: string }> = {
    mcp: {
      title: tx("加到 Claude、Cursor 或任何 MCP 客户端", "Add to Claude, Cursor or any MCP client"),
      body: `# ${tx("1. 拿到代码", "1. Get the code")}\ngit clone ${REPO}\ncd worthwhere && pnpm install\n\n# ${tx("2a. Claude Code", "2a. Claude Code")}\nclaude mcp add worthwhere -- npx tsx $PWD/mcp/server.ts\n\n# ${tx("2b. Claude Desktop / Cursor 的配置", "2b. Claude Desktop / Cursor config")}\n{\n  "mcpServers": {\n    "worthwhere": {\n      "command": "npx",\n      "args": ["tsx", "/path/to/worthwhere/mcp/server.ts"]\n    }\n  }\n}`,
    },
    ts: {
      title: tx("在你自己的 Agent 代码里调用", "Call it from your own agent code"),
      body: `import { compare } from "./worthwhere/packages/agent/compare";\n\nconst r = await compare("AAPL", 10000);\n\nr.best;   // ${tx("该买的正版和场所、到手枚数、和正股差多少", "token and venue to buy, tokens, gap to the stock")}\nr.avoid;  // ${tx("别碰的那个，少拿多少美元", "the one to avoid, and how many dollars less")}\nr.quotes; // ${tx("背后每一个实时报价", "every live quote behind it")}`,
    },
    http: {
      title: tx("不写代码：每小时更新的 JSON", "No code: hourly JSON"),
      body: `curl ${QUOTES_URL}\n\n# ${tx("每只股票在 $1K / $10K / $50K 时：", "For each stock at $1K / $10K / $50K:")}\n# best  → ${tx("到手最多的正版代币", "the official token that gives the most")}\n# avoid → ${tx("少拿最多的那个，差多少美元", "the one that gives least, and by how much")}`,
    },
    cli: {
      title: tx("命令行", "Command line"),
      body: `npx tsx scripts/compare.ts AAPL 10000`,
    },
  };

  return (
    <main className="agent-page ag">
      <section className="ag-hero">
        <div>
          <h1>{tx("下一位买家，", "The next buyer")}<br />{tx("可能是 AI。", "may be an AI.")}</h1>
          <p className="ag-lead">
            {tx(
              "给你的 Agent 一个比价工具：告诉它买哪只股票、花多少 USDC，它拿回该买哪个正版、走哪个场所、别碰哪个，以及背后的每一个实时报价。免费，不用注册，不用 key。",
              "Give your agent a comparison tool: tell it the stock and the USDC amount, and it gets back which official token to buy, through which venue, what to avoid, and every live quote behind it. Free, no sign-up, no key.",
            )}
          </p>
          <div className="actions">
            <button className="primary" onClick={() => (document.getElementById("try")?.scrollIntoView({ behavior: "smooth" }), run())}>{tx("在线调用一次", "Call it now")}</button>
            <a href="#/agent" className="button" onClick={(e) => (e.preventDefault(), document.getElementById("connect")?.scrollIntoView({ behavior: "smooth" }))}>{tx("怎么接入", "How to connect")}</a>
          </div>
          <dl className="ag-spec">
            <div><dt>MCP</dt><dd>{tx("2 个工具，Claude / Cursor 直接用", "2 tools for Claude / Cursor")}</dd></div>
            <div><dt className="num">{tx(`${m.stocks.length} 只美股`, `${m.stocks.length} stocks`)}</dt><dd>{tx(`${tokensCount} 个 Solana 正版代币`, `${tokensCount} official Solana tokens`)}</dd></div>
            <div><dt>{tx("免费", "Free")}</dt><dd>{tx("无需注册和 key", "no sign-up, no key")}</dd></div>
          </dl>
        </div>
        <div className="ag-chat card">
          <div className="ag-msg user">{tx("帮我用 1 万 USDC 买点苹果股票，链上的。", "Buy me $10,000 of Apple, onchain.")}</div>
          <div className="ag-tool"><code>compare_stock_quote</code> <span className="num">{`{ "symbol": "AAPL", "amount_usdc": 10000 }`}</span></div>
          <div className="ag-msg bot">
            {tx("买 Ondo 的 AAPLon，走 Jupiter 做市商，预计到手 29.247 枚。别在 Orca 买 xStocks 版，那样会少拿 $277。", "Buy Ondo's AAPLon through Jupiter market makers: about 29.247 tokens. Don't buy the xStocks version on Orca; that gives $277 less.")}
          </div>
          <small className="source">{tx("示例对话；数字来自 12 月 11 日的一次真实调用", "Example exchange; numbers from a real call on Dec 11")}</small>
        </div>
      </section>

      <section id="try" className="card ag-try">
        <div className="ag-try-head">
          <div>
            <h2>{tx("在线调用一次", "Call it now")}</h2>
            <p className="source">{tx("这里运行的就是 MCP 工具背后的同一个函数，直接问 Jupiter 实时报价。", "This runs the same function the MCP tool runs, asking Jupiter live.")}</p>
          </div>
          <div className="actions try-controls">
            <StockPicker value={symbol} onChange={(s) => (setSymbol(s), setRes(null))} compact />
            <AmountPicker value={amount} onChange={(a) => (setAmount(a), setRes(null))} />
            <button className="primary" onClick={run} disabled={busy}>{busy ? tx("正在询价…", "Asking…") : <><code className="ag-fn">compare_stock_quote</code></>}</button>
          </div>
        </div>
        {res && (
          <div className="ag-summary">
            {res.best && (
              <p style={issuerVar(res.best.issuer)}><IssuerMark issuer={res.best.issuer} size={26} />
                <span>{tx(`买 ${res.best.token}（${res.best.issuer}），走 ${venueCn(res.best.venue)}，到手 ${tokens(res.best.tokens)} 枚`, `Buy ${res.best.token} (${res.best.issuer}) via ${res.best.venue}: ${tokens(res.best.tokens)} tokens`)}</span></p>
            )}
            {res.avoid && (
              <p className="avoid"><IssuerMark issuer={res.avoid.issuer} size={26} />
                <span>{tx(`别在 ${venueCn(res.avoid.venue)} 买 ${res.avoid.issuer} 版：少拿 ${cash(res.avoid.gives_less_usd, 2)}`, `Avoid ${res.avoid.issuer} via ${res.avoid.venue}: ${cash(res.avoid.gives_less_usd, 2)} less`)}</span></p>
            )}
          </div>
        )}
        {err ? <pre className="ag-json"><span className="avoid">{err}</span></pre> : res ? <JsonView value={res} /> : busy ? <div className="ag-wait"><i /><i /><i /></div> : null}
      </section>

      <section id="connect" className="ag-connect">
        <h2>{tx("四种接法", "Four ways in")}</h2>
        <div className="ag-tabs" role="tablist">
          {([["mcp", "MCP"], ["ts", "TypeScript"], ["http", tx("HTTP · 每小时", "HTTP · hourly")], ["cli", tx("命令行", "CLI")]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="card ag-code">
          <p>{snippets[tab].title}</p>
          <pre>{snippets[tab].body}</pre>
        </div>
        <div className="ag-tools">
          <div className="card"><code>compare_stock_quote</code><p>{tx("输入股票代码和 USDC 金额。返回 best（该买的正版、场所、到手枚数、和正股差多少、买完马上卖回亏多少）、avoid（别碰哪个、少拿多少美元）和全部实时报价。冒名代币从不出现。", "Takes a ticker and a USDC amount. Returns best (token, venue, tokens, gap to the stock, sell-back loss), avoid (what not to buy and how many dollars less) and every live quote. Lookalikes never appear.")}</p></div>
          <div className="card"><code>list_stocks</code><p>{tx("覆盖的美股和每个正版代币：发行机构、合约地址、在哪些 Solana 池子有流动性。", "The stocks covered and each official token: issuer, mint, and the Solana venues where it has pools.")}</p></div>
        </div>
        <p className="source">{tx("报价来自 Jupiter；代币清单和 Solana 池子来自 CoinGecko 链上数据，每小时更新。返回的是报价，不是成交结果，也不是投资建议。", "Quotes from Jupiter; token list and Solana pools from CoinGecko onchain data, hourly. Results are quotes, not fills, and not financial advice.")}</p>
      </section>
    </main>
  );
}
