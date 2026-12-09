import { test } from "node:test";
import assert from "node:assert/strict";
import { order, quoteBuy, USDC } from "../packages/quotes/src/jupiter";
const response = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
test("reject zero output, wrong amount, mismatched mint and error responses", async () => {
  for (const j of [
    { inAmount: "100", outAmount: "0" },
    { inAmount: "99", outAmount: "10" },
    { inAmount: "100", outAmount: "10", outputMint: "wrong" },
    { inAmount: "100", outAmount: "10", errorCode: 1 },
    { inAmount: "100", outAmount: "NaN" },
  ]) await assert.rejects(order("a", "b", 100n, { fetchImpl: async () => response(j) }), /invalid quote/);
});
test("sell-back preserves raw integer above Number safe precision", async () => {
  const raw = "9007199254740993";
  const calls: URL[] = [];
  await quoteBuy({ iss: "test", mint: "token", dec: 9 }, 1000, { fetchImpl: async (input) => {
    const u = new URL(String(input)); calls.push(u);
    return response({ inAmount: u.searchParams.get("amount"), outAmount: calls.length === 1 ? raw : "999000000" });
  } });
  assert.equal(calls[1].searchParams.get("amount"), raw);
  assert.equal(calls[1].searchParams.get("outputMint"), USDC);
});
test("already cancelled and zero amount requests never call fetch", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return response({}); };
  await assert.rejects(order("a", "b", 100n, { signal: AbortSignal.abort(), fetchImpl }));
  await assert.rejects(order("a", "b", 0n, { fetchImpl }));
  assert.equal(calls, 0);
});
test("failed sell-back leaves unknown exit rather than manufactured zero loss", async () => {
  let calls = 0;
  const q = await quoteBuy({ iss: "test", mint: "token", dec: 6 }, 1000, { fetchImpl: async () => ++calls === 1 ? response({ inAmount: "1000000000", outAmount: "10000000" }) : new Response("", {status: 400}) });
  assert.equal(q.roundTripPct, null);
  assert.equal(q.sell, null);
});
