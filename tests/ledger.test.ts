import { test } from "node:test";
import assert from "node:assert/strict";
import { buyLot, sellLot } from "../packages/quotes/src/ledger";
import { quoteStock, stocks } from "../apps/web/src/data";
test("buy creates holding and full sale consumes it once", () => {
  const q = quoteStock("NVDA", 10000).best!;
  const bought = buyLot({ lots: [], history: [] }, "NVDA", q);
  assert.equal(bought.lots[0].units, q.shares);
  const sold = sellLot(bought, bought.lots[0].id, 150);
  assert.equal(sold.lots.length, 0);
  assert.equal(sold.history[0].cash, q.shares * 150);
  assert.throws(() => sellLot(sold, bought.lots[0].id, 150));
  assert.equal(bought.lots.length, 1);
});
test("restricted quotes and invalid sell prices cannot become orders", () => {
  const q = quoteStock("AAPL", 10000).rows.find((r) => !r.eligible)!;
  assert.throws(() => buyLot({ lots: [], history: [] }, "AAPL", q));
  const bought = buyLot(
    { lots: [], history: [] },
    "NVDA",
    quoteStock("NVDA", 10000).best!,
  );
  assert.throws(() => sellLot(bought, bought.lots[0].id, NaN));
  assert.throws(() => sellLot(bought, bought.lots[0].id, -1));
});
test("unknown stock is not silently substituted", () =>
  assert.throws(() => quoteStock("UNKNOWN", 10000)));
test("every supported stock and amount yields finite quantities", () => {
  for (const stock of stocks)
    for (const amount of [1000, 9999, 10000, 25000, 50000]) {
      const q = quoteStock(stock.tic, amount);
      for (const r of q.rows) {
        assert.ok(Number.isFinite(r.price) && r.price > 0);
        assert.ok(Number.isFinite(r.shares) && r.shares > 0);
      }
      if (q.best) assert.equal(q.best.eligible, true);
    }
});
