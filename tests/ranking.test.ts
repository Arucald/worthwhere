import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rankQuotes,
  interpolate,
  weightedReference,
  type Quote,
} from "../packages/quotes/src/index";
const q = (
  issuer: string,
  price: number,
  overrides: Partial<Quote> = {},
): Quote => ({
  issuer,
  price,
  shares: 10000 / price,
  mint: "example",
  roundTripPct: 0.4,
  reference: 100,
  amount: 10000,
  evidence: "live",
  method: "pool",
  asOf: "2026-12-09T00:00:00Z",
  ...overrides,
});
test("cheapest whitelist or illiquid exit cannot win", () => {
  const r = rankQuotes([
    q("Securitize", 98),
    q("Ondo", 99, { roundTripPct: 87 }),
    q("xStocks", 100),
  ]);
  assert.equal(r.best?.issuer, "xStocks");
  assert.equal(r.rows.at(-1)?.issuer, "Securitize");
  assert.equal(r.gapUsd, null);
  assert.equal(r.close, false);
});
test("unknown exit or reference is not a recommendation", () => {
  assert.equal(rankQuotes([q("Ondo", 100, { roundTripPct: null })]).best, null);
  assert.equal(rankQuotes([q("Ondo", 100, { reference: null })]).best, null);
});
test("absolute reference deviation rejects cheap anomalies too", () => {
  assert.equal(rankQuotes([q("Ondo", 96)]).best, null);
  assert.equal(rankQuotes([q("Ondo", 104)]).best, null);
});
test("less than 0.3 percent produces close outcome", () => {
  assert.equal(rankQuotes([q("xStocks", 100), q("Ondo", 100.1)]).close, true);
  assert.equal(rankQuotes([q("xStocks", 100), q("Ondo", 100.5)]).close, false);
});
test("'any of them is fine' checks every eligible quote, not just the top two", () => {
  const r = rankQuotes([q("xStocks", 100), q("Ondo", 100.1), q("Backpack", 101)]);
  assert.equal(r.close, false);
  assert.ok(r.spreadUsd! > r.gapUsd!);
});
test("cost of a wrong pick counts issuers that are not recommended", () => {
  const r = rankQuotes([q("xStocks", 100), q("Ondo", 100.1), q("Backpack", 103, { roundTripPct: 5 })]);
  assert.equal(r.best?.issuer, "xStocks");
  assert.equal(r.worst?.issuer, "Backpack");
  assert.ok(Math.abs(r.costUsd! - (100 - 10000 / 103) * 100) < 1e-9);
  assert.equal(r.close, false);
  assert.ok(r.rows.find((x) => x.issuer === "Backpack")!.lossUsd! > 0);
});
test("an excluded issuer that gives more tokens never makes the choice 'close'", () => {
  const r = rankQuotes([q("xStocks", 100), q("Ondo", 99.9, { roundTripPct: 2 })]);
  assert.equal(r.costUsd, 0);
  assert.equal(r.close, false);
});
test("whitelist rows are never compared and never show a zero loss", () => {
  const r = rankQuotes([q("Securitize", 95), q("xStocks", 100), q("Ondo", 101)]);
  const s = r.rows.find((x) => x.issuer === "Securitize")!;
  assert.equal(s.eligible, false);
  assert.equal(s.lossUsd, null);
  assert.equal(r.best?.issuer, "xStocks");
  assert.equal(r.rows.at(-1)?.issuer, "Securitize");
});
test("missing bucket stays missing and invalid input fails", () => {
  assert.equal(interpolate([100, null, 103], 5000), null);
  assert.equal(interpolate([100, 101, 103], 10000), 101);
  assert.equal(interpolate([100, 101, 103], NaN), null);
  assert.equal(interpolate([100, 101, 103], 500), null);
});
test("reference only weights valid positive volumes", () => {
  assert.equal(
    weightedReference([
      { price: 100, volume: 1 },
      { price: 102, volume: 3 },
      { price: 999, volume: 0 },
    ]),
    101.5,
  );
  assert.equal(weightedReference([]), null);
});

test("non-finite reference cannot produce a recommendation", () => {
  assert.equal(rankQuotes([q("Ondo", 100, { reference: Infinity })]).best, null);
  assert.equal(rankQuotes([q("Ondo", 100, { reference: NaN })]).best, null);
});
