import raw from "../../../demo-data/quotes.json";
import {
  interpolate,
  rankQuotes,
  type Quote,
} from "../../../packages/quotes/src/index";
export const stocks = raw.stocks;
export const snapshotTime = raw.quoteAsOf;
export function quoteStock(symbol: string, amount: number) {
  const stock = stocks.find((s) => s.tic === symbol);
  if (!stock) throw new RangeError("Unknown stock symbol");
  const quotes: Quote[] = stock.versions.flatMap((v) => {
    const price = interpolate(v.buy, amount),
      sell = interpolate(v.sell, amount);
    if (price === null || price <= 0) return [];
    return [
      {
        issuer: v.iss,
        mint: v.mint,
        price,
        shares: amount / price,
        amount,
        reference: stock.fair,
        roundTripPct: sell === null ? null : (1 - sell / price) * 100,
        evidence: "snapshot-estimate" as const,
        logo: v.logo,
        holders: v.holders,
        method:
          v.ex[amount < 3162 ? 0 : amount < 22360 ? 1 : 2] === "R"
            ? "rfq"
            : "pool",
        asOf: snapshotTime,
      },
    ];
  });
  return { stock, ...rankQuotes(quotes) };
}
export function spreadRows() {
  return stocks
    .map((s) => {
      const q = quoteStock(s.tic, 10000);
      const ok = q.rows.filter((x) => x.eligible);
      return {
        symbol: s.tic,
        cn: s.cn,
        best: ok[0],
        worst: ok.at(-1),
        gap: ok.length > 1 ? (ok[0].shares - ok.at(-1)!.shares) * s.fair : 0,
      };
    })
    .filter((s) => s.best && s.worst)
    .sort((a, b) => b.gap - a.gap);
}
export function venueLeaders() {
  const map = new Map<string, number>();
  stocks.forEach((s) =>
    s.venues
      .filter((v) => v.type === "cex")
      .forEach((v) => map.set(v.venue, (map.get(v.venue) || 0) + v.vol)),
  );
  return [...map].sort((a, b) => b[1] - a[1]).slice(0, 10);
}
export function chainLeaders() {
  const map = new Map<string, number>();
  stocks.forEach((s) =>
    Object.values(s.groups).forEach((g) => {
      for (const [k, v] of Object.entries(g.chains)) {
        if (k === "中心化交易所" || k === "发行方平台") continue;
        map.set(k, (map.get(k) || 0) + Number(v));
      }
    }),
  );
  return [...map].sort((a, b) => b[1] - a[1]);
}
