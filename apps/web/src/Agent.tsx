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
      title: tx("加入 Claude、Cursor，或任何支持 MCP 的客户端。", "Add it to Claude, Cursor, or any MCP client."),
      body: `# ${tx("1. 拿到代码", "1. Get the code")}\ngit clone ${REPO}\ncd worthwhere && pnpm install\n\n# ${tx("2a. Claude Code", "2a. Claude Code")}\nclaude mcp add worthwhere -- npx tsx $PWD/mcp/server.ts\n\n# ${tx("2b. Claude Desktop / Cursor 的配置", "2b. Claude Desktop / Cursor config")}\n{\n  "mcpServers": {\n    "worthwhere": {\n      "command": "npx",\n      "args": ["tsx", "/path/to/worthwhere/mcp/server.ts"]\n    }\n  }\n}`,
    },
    ts: {
      title: tx("在你的 Agent 代码里，直接调用。", "Call it straight from your agent's code."),
      body: `import { compare } from "./worthwhere/packages/agent/compare";\n\nconst r = await compare("AAPL", 10000);\n\nr.best;   // ${tx("该买的正版和场所、到手枚数、和正股差多少", "token and venue to buy, tokens, gap to the stock")}\nr.avoid;  // ${tx("别碰的那个，少拿多少美元", "the one to avoid, and how many dollars less")}\nr.quotes; // ${tx("背后每一个实时报价", "every live quote behind it")}`,
    },
    http: {
      title: tx("无需代码。每小时更新的 JSON。", "No code. JSON, updated hourly."),
      body: `curl ${QUOTES_URL}\n\n# ${tx("每只股票在 $1K / $10K / $50K 时：", "For each stock at $1K / $10K / $50K:")}\n# best  → ${tx("到手最多的正版代币", "the official token that gives the most")}\n# avoid → ${tx("少拿最多的那个，差多少美元", "the one that gives least, and by how much")}`,
    },
    cli: {
      title: tx("在终端里，试一次。", "Try it in a terminal."),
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
              "Worthwhere 现已支持 MCP。你的 Agent 只需问一句，就知道哪里值得买。",
              "Worthwhere now speaks MCP. Your agent asks once, and knows where it's worth buying.",
            )}
          </p>
          <div className="actions">
            <button className="primary" onClick={() => (document.getElementById("try")?.scrollIntoView({ behavior: "smooth" }), run())}>{tx("现在试试", "Try it now")}</button>
            <a href="#/agent" className="button" onClick={(e) => (e.preventDefault(), document.getElementById("connect")?.scrollIntoView({ behavior: "smooth" }))}>{tx("接入方式", "How to connect")}</a>
          </div>
          <dl className="ag-spec">
            <div><dt>{tx("实时", "Live")}</dt><dd>{tx("每一次，都是现场询价", "Every answer, quoted on the spot")}</dd></div>
            <div><dt className="num">{tx(`${m.stocks.length} 只美股`, `${m.stocks.length} stocks`)}</dt><dd>{tx(`${tokensCount} 个正版代币，全部覆盖`, `All ${tokensCount} official tokens`)}</dd></div>
            <div><dt>{tx("开放", "Open")}</dt><dd>{tx("无需注册，无需密钥", "No sign-up. No key.")}</dd></div>
          </dl>
        </div>
        <div className="ag-chat card">
          <div className="ag-msg user">{tx("用 1 万 USDC，帮我在链上买点苹果。", "Buy me $10,000 of Apple, onchain.")}</div>
          <div className="ag-tool"><code>compare_stock_quote</code> <span className="num">{`{ "symbol": "AAPL", "amount_usdc": 10000 }`}</span></div>
          <div className="ag-msg bot">
            {tx("建议买 Ondo 的 AAPLon，经 Jupiter 做市商成交，约 29.247 枚。Orca 上的 xStocks 版会少拿 $277，已为你避开。", "Go with Ondo's AAPLon via Jupiter market makers: about 29.247 tokens. The xStocks version on Orca would give $277 less, so I've steered clear.")}
          </div>
          <small className="source">{tx("示例对话。数字取自 12 月 11 日的一次真实调用。", "Example exchange; numbers from a real call on Dec 11")}</small>
        </div>
      </section>

      <section id="try" className="card ag-try">
        <div className="ag-try-head">
          <div>
            <h2>{tx("亲自试一次。", "Try it yourself.")}</h2>
            <p className="source">{tx("与 Agent 调用的是同一个函数。报价，实时来自 Jupiter。", "The same function your agent calls. Quotes, live from Jupiter.")}</p>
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
        <h2>{tx("一行配置，即可接入。", "One line to connect.")}</h2>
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
          <div className="card"><code>compare_stock_quote</code><p>{tx("给它一只股票和一笔 USDC。它会告诉你买哪一个、在哪儿买、避开哪一个，并附上每一个实时报价。只看官方合约。", "Give it a stock and an amount of USDC. It tells you what to buy, where, and what to avoid, with every live quote attached. Official contracts only.")}</p></div>
          <div className="card"><code>list_stocks</code><p>{tx("每一只覆盖的美股，以及它的全部正版代币和交易场所。", "Every stock covered, with all its official tokens and venues.")}</p></div>
        </div>
        <p className="source">{tx("报价来自 Jupiter，代币与池子数据来自 CoinGecko，每小时更新。所示为报价，不代表成交，亦不构成投资建议。", "Quotes from Jupiter; token list and Solana pools from CoinGecko onchain data, hourly. Results are quotes, not fills, and not financial advice.")}</p>
      </section>
    </main>
  );
}
