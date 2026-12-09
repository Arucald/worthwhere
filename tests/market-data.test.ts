import { test } from "node:test";
import assert from "node:assert/strict";
import snapshot from "../demo-data/market-fallback.json";
import { isMarketData } from "../apps/web/src/marketData";
test("invalid remote payload cannot replace a working snapshot", () => {
  assert.equal(isMarketData(snapshot), true);
  for (const bad of [null, {}, { stocks: [{}] }, { ...snapshot, kpis: null }, { ...snapshot, stocks: [{ ...snapshot.stocks[0], versions: null }] }]) assert.equal(isMarketData(bad), false);
});
