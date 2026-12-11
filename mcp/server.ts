/**
 * Worthwhere MCP server (stdio). Gives an AI agent two tools:
 *   compare_stock_quote  – for a US stock and a USDC amount: the official token and venue that gives the most,
 *                          the one to avoid, and every live quote behind it
 *   list_stocks          – the stocks covered and their official Solana tokens
 * Keyless and free. Run it with:  npx tsx mcp/server.ts
 * Add it to an MCP client (Claude Desktop, Claude Code, Cursor) as a stdio server with that command.
 */
import { createInterface } from "node:readline";
import { compare, listStocks, MIN_USDC, MAX_USDC } from "../packages/agent/compare";

const TOOLS = [
  {
    name: "compare_stock_quote",
    description:
      "Before buying a tokenized US stock on Solana, compare every official version (xStocks, Ondo, Backpack) across Jupiter's market makers and each Solana pool, for a given USDC amount. Returns the best token and venue, the one to avoid and how much less it gives, and all live quotes. Lookalike tokens are never included.",
    inputSchema: {
      type: "object",
      properties: {
        symbol: { type: "string", description: "US stock ticker, e.g. AAPL, NVDA, TSLA, SPY" },
        amount_usdc: { type: "number", minimum: MIN_USDC, maximum: MAX_USDC, description: "How much USDC to spend" },
      },
      required: ["symbol", "amount_usdc"],
      additionalProperties: false,
    },
  },
  {
    name: "list_stocks",
    description: "List the US stocks Worthwhere covers on Solana, with each official token, its mint and the venues where it has pools.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

const send = (msg: unknown) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id: unknown, result: unknown) => send({ jsonrpc: "2.0", id, result });
const fail = (id: unknown, code: number, message: string) => send({ jsonrpc: "2.0", id, error: { code, message } });

async function handle(msg: any) {
  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return; // notifications need no answer
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "worthwhere", version: "0.1.0" },
        instructions: "Use compare_stock_quote before buying a tokenized US stock on Solana. Recommend the 'best' token and venue, and warn about 'avoid'. Quotes are live and change within seconds.",
      });
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, { tools: TOOLS });
    case "tools/call": {
      const name = params?.name, args = params?.arguments ?? {};
      try {
        const out = name === "compare_stock_quote" ? await compare(String(args.symbol ?? ""), Number(args.amount_usdc))
          : name === "list_stocks" ? await listStocks()
          : null;
        if (out === null) return fail(id, -32602, `unknown tool ${name}`);
        return reply(id, { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: Array.isArray(out) ? { stocks: out } : out, isError: false });
      } catch (e: any) {
        return reply(id, { content: [{ type: "text", text: String(e?.message ?? e) }], isError: true });
      }
    }
    default:
      return fail(id, -32601, `method not found: ${method}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg: any;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
  void handle(msg);
});
