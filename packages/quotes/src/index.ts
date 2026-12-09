export type Issuer = "xStocks" | "Ondo" | "Backpack" | "Securitize";
export const colors: Record<string, string> = {
  xStocks: "#4F8DEB",
  Ondo: "#D0873F",
  Backpack: "#9479EC",
  Securitize: "#2FAE8C",
};
export type Quote = {
  issuer: string;
  mint: string;
  price: number;
  shares: number;
  roundTripPct: number | null;
  reference: number | null;
  amount: number;
  evidence: "live" | "snapshot-estimate";
  logo?: string | null;
  holders?: number | null;
  method: string;
  asOf: string;
};
export type Ranked = Quote & {
  eligible: boolean;
  reason:
    | "whitelist"
    | "no-exit"
    | "exit-loss"
    | "deviation"
    | "no-reference"
    | null;
  deviation: number | null;
};
export function rankQuotes(quotes: Quote[]) {
  const rows: Ranked[] = quotes
    .map((q) => {
      const deviation =
        q.reference && q.reference > 0
          ? (q.price / q.reference - 1) * 100
          : null;
      let reason: Ranked["reason"] = null;
      if (q.issuer === "Securitize") reason = "whitelist";
      else if (
        !Number.isFinite(q.price) ||
        q.price <= 0 ||
        !Number.isFinite(q.shares) ||
        q.shares <= 0 ||
        q.roundTripPct === null ||
        !Number.isFinite(q.roundTripPct)
      )
        reason = "no-exit";
      else if (q.roundTripPct > 1) reason = "exit-loss";
      else if (deviation === null) reason = "no-reference";
      else if (Math.abs(deviation) > 3) reason = "deviation";
      return { ...q, deviation, reason, eligible: !reason };
    })
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        Number(a.reason === "whitelist") - Number(b.reason === "whitelist") ||
        b.shares - a.shares,
    );
  const eligible = rows.filter((q) => q.eligible),
    best = eligible[0] ?? null,
    second = eligible[1] ?? null;
  const gapUsd =
    best && second && best.reference
      ? (best.shares - second.shares) * best.reference
      : null;
  return {
    rows,
    best,
    second,
    gapUsd,
    close: gapUsd !== null && !!best && gapUsd < best.amount * 0.003,
  };
}
export function interpolate(prices: (number | null)[], amount: number) {
  if (!Number.isFinite(amount) || amount < 1000 || amount > 50000)
    throw new RangeError("Amount must be between 1000 and 50000 USDC");
  const points = [1000, 10000, 50000],
    exact = points.indexOf(amount);
  if (exact >= 0) return prices[exact] ?? null;
  const i = amount < 10000 ? 0 : 1,
    a = prices[i],
    b = prices[i + 1];
  if (a == null || b == null || a <= 0 || b <= 0) return null;
  return (
    a +
    (b - a) *
      (Math.log(amount / points[i]) / Math.log(points[i + 1] / points[i]))
  );
}
export function weightedReference(rows: { price: number; volume: number }[]) {
  const valid = rows.filter(
    (x) =>
      Number.isFinite(x.price) &&
      x.price > 0 &&
      Number.isFinite(x.volume) &&
      x.volume > 0,
  );
  const volume = valid.reduce((s, x) => s + x.volume, 0);
  return volume
    ? valid.reduce((s, x) => s + x.price * x.volume, 0) / volume
    : null;
}
