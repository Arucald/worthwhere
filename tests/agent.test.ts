import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { compare, listStocks } from "../packages/agent/compare";
import { USDC } from "../packages/quotes/src/index";

// Three official versions with different prices, plus pools; one venue gives fewer tokens than the rest.
const market = {
  asOf: "2026-12-11T00:00:00Z",
  stocks: [{
    tic: "AAPL", en: "Apple", cn: "苹果", ref: 340, stock: { px: 341.43, at: "2026-12-10T21:00:00Z" },
    versions: [
      { iss: "xStocks", sym: "AAPLx", mint: "MINTX", dec: 8, pools: [{ dex: "orca", name: "Orca", jup: "Whirlpool", liq: 20000 }, { dex: "raydium-clmm", name: "Raydium CLMM", jup: "Raydium CLMM", liq: 500000 }] },
      { iss: "Ondo", sym: "AAPLon", mint: "MINTO", dec: 9, pools: [] },
      { iss: "Backpack", sym: "AAPL", mint: "MINTB", dec: 6, pools: [] },
      { iss: "Securitize", sym: "AAPL", mint: "MINTS", dec: 6, pools: [] },
    ],
  }],
};
const PX: Record<string, number> = { MINTX: 342.0, MINTO: 341.9, MINTB: 344.5 };
const DEC: Record<string, number> = { MINTX: 8, MINTO: 9, MINTB: 6 };
const fakeFetch = (async (input: any) => {
  const u = new URL(String(input));
  const inMint = u.searchParams.get("inputMint")!, outMint = u.searchParams.get("outputMint")!, amt = BigInt(u.searchParams.get("amount")!);
  const dex = u.searchParams.get("dexes");
  let out: bigint;
  if (inMint === USDC) {
    const px = PX[outMint] * (dex === "Whirlpool" ? 1.025 : dex ? 1.003 : 1);
    out = BigInt(Math.floor((Number(amt) / 1e6 / px) * 10 ** DEC[outMint]));
  } else {
    out = BigInt(Math.floor((Number(amt) / 10 ** DEC[inMint]) * PX[inMint] * 0.997 * 1e6));
  }
  return new Response(JSON.stringify({ inAmount: String(amt), outAmount: String(out), otherAmountThreshold: String(out), router: dex ? "metis" : "iris", routePlan: [], inputMint: inMint, outputMint: outMint }), { status: 200 });
}) as typeof fetch;

test("compare picks the most tokens among recommended issuers and names the worst venue", async () => {
  const r = await compare("aapl", 10000, { market: market as any, fetchImpl: fakeFetch });
  assert.equal(r.symbol, "AAPL");
  assert.equal(r.best?.issuer, "Ondo");
  assert.equal(r.avoid?.venue, "Orca");
  assert.ok((r.avoid?.gives_less_usd ?? 0) > 200);
  assert.ok(r.quotes.length >= 5);
  assert.ok(r.official_mints.every((x) => x.issuer !== "Securitize"));
});

test("compare rejects bad input", async () => {
  await assert.rejects(compare("ZZZZ", 1000, { market: market as any, fetchImpl: fakeFetch }), /unknown symbol/);
  await assert.rejects(compare("AAPL", 5, { market: market as any, fetchImpl: fakeFetch }), /between/);
});

test("listStocks lists official tokens only", async () => {
  const l = await listStocks({ market: market as any });
  assert.deepEqual(l[0].tokens.map((t) => t.issuer), ["xStocks", "Ondo", "Backpack"]);
});

test("MCP server answers initialize and tools/list over stdio", async () => {
  const p = spawn("npx", ["tsx", "mcp/server.ts"], { stdio: ["pipe", "pipe", "inherit"] });
  const lines: any[] = [];
  let buf = "";
  p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) + "\n");
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
  const t0 = Date.now();
  while (lines.length < 2 && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 50));
  p.kill();
  assert.equal(lines[0].result.serverInfo.name, "worthwhere");
  assert.deepEqual(lines[1].result.tools.map((t: any) => t.name), ["compare_stock_quote", "list_stocks"]);
});
