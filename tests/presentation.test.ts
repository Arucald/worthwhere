import { test } from "node:test";
import assert from "node:assert/strict";
import { failReason } from "../apps/web/src/live";
import { QuoteError } from "../packages/quotes/src/index";
import { usd } from "../apps/web/src/core";

test("each failure keeps its own reason", () => {
  assert.equal(failReason(new QuoteError("timeout", "slow")), "timeout");
  assert.equal(failReason(new QuoteError("no-route", "HTTP 400: no route")), "no-route");
  assert.equal(failReason(new QuoteError("http", "HTTP 400")), "no-quote");
  assert.equal(failReason(new QuoteError("http", "HTTP 429")), "limited");
  assert.equal(failReason(new QuoteError("network", "TypeError")), "error");
  assert.equal(failReason(new QuoteError("no-route", "mint units changed during quote")), "units");
  assert.equal(failReason(new QuoteError("no-route", "mint decimals mismatch")), "units");
  assert.equal(failReason(new Error("Mint units unavailable or stale")), "units");
});

test("small dollar differences never round to $0", () => {
  assert.equal(usd(0), "$0");
  assert.equal(usd(0.004), "< $0.01");
  assert.equal(usd(0.42), "$0.42");
  assert.equal(usd(7.5), "$7.50");
  assert.equal(usd(87.4), "$87");
  assert.equal(usd(-0.3), "-$0.30");
});
