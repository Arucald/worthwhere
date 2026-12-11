export type Issuer = "xStocks" | "Ondo" | "Backpack" | "Securitize";
export const colors: Record<string, string> = {
  xStocks: "#25B193",
  Ondo: "#5B8CFF",
  Backpack: "#F0525B",
  Securitize: "#C99A2A",
};
/** Token decimals by issuer on Solana. The refresh script overwrites these per mint from Jupiter's token list. */
export const DECIMALS: Record<string, number> = {
  xStocks: 8,
  Ondo: 9,
  Backpack: 6,
  Securitize: 6,
};
/** Issuers an ordinary wallet cannot buy from. They are shown, never ranked. */
export const RESTRICTED = new Set(["Securitize"]);
export const LIMITS = {
  /** Round-trip loss above this is not recommended. */
  maxRoundTripPct: 1,
  /** Price further than this from the reference is not recommended. */
  maxDeviationPct: 3,
  /** Differences below this share of the amount are reported as "any of them is fine". */
  closePct: 0.3,
};
export type Evidence = "live" | "hourly" | "snapshot";
export type Quote = {
  issuer: string;
  mint: string;
  /** USDC paid per token. For a sell, USDC received per token. */
  price: number;
  /** Tokens received when buying, tokens sold when selling. */
  shares: number;
  /** USDC spent when buying, USDC received when selling. */
  amount: number;
  /** Loss if the tokens were sold straight back, in percent of the amount. null = no sell quote. */
  roundTripPct: number | null;
  reference: number | null;
  evidence: Evidence;
  logo?: string | null;
  holders?: number | null;
  method: string;
  asOf: string;
  raw?: unknown;
};
export type Reason =
  | "whitelist"
  | "no-exit"
  | "exit-loss"
  | "deviation"
  | "no-reference"
  | null;
export type Ranked = Quote & {
  eligible: boolean;
  reason: Reason;
  deviation: number | null;
  /** USDC value lost against the best eligible quote. null when the row is not compared. */
  lossUsd: number | null;
};
export function classify(q: Quote): { reason: Reason; deviation: number | null } {
  const deviation =
    q.reference && Number.isFinite(q.reference) && q.reference > 0 ? (q.price / q.reference - 1) * 100 : null;
  let reason: Reason = null;
  if (RESTRICTED.has(q.issuer)) reason = "whitelist";
  else if (
    !Number.isFinite(q.amount) || q.amount <= 0 ||
    !Number.isFinite(q.price) ||
    q.price <= 0 ||
    !Number.isFinite(q.shares) ||
    q.shares <= 0 ||
    q.roundTripPct === null ||
    !Number.isFinite(q.roundTripPct)
  )
    reason = "no-exit";
  else if (q.roundTripPct > LIMITS.maxRoundTripPct) reason = "exit-loss";
  else if (deviation === null) reason = "no-reference";
  else if (Math.abs(deviation) > LIMITS.maxDeviationPct) reason = "deviation";
  return { reason, deviation };
}
/**
 * Ranks buy quotes by tokens received. Only eligible quotes can be recommended.
 * gapUsd: best vs runner-up (eligible). spreadUsd: best vs the worst eligible quote.
 * costUsd: the cost of a wrong pick, best eligible vs the worst quote an ordinary wallet could get
 *   (every quoted issuer except restricted ones, eligible or not). This is the headline number:
 *   an issuer that is not recommended is still one a user might pick.
 * close: costUsd is below LIMITS.closePct of the amount and every issuer an ordinary wallet can use is eligible,
 *   so "any of them is fine". An issuer that is not recommended rules this out even when it gives more tokens.
 */
export function rankQuotes(quotes: Quote[]) {
  const base = quotes.map((q) => {
    const c = classify(q);
    return { ...q, ...c, eligible: !c.reason, lossUsd: null as number | null };
  });
  const eligible = base
    .filter((q) => q.eligible)
    .sort((a, b) => b.shares - a.shares);
  const best = eligible[0] ?? null,
    second = eligible[1] ?? null,
    worstEligible = eligible.at(-1) ?? null;
  const value = (tokens: number) => tokens * (best?.reference ?? best?.price ?? 0);
  const open = base.filter((q) => q.reason !== "whitelist" && Number.isFinite(q.shares) && q.shares > 0);
  for (const q of open) q.lossUsd = best ? Math.max(0, value(best.shares - q.shares)) : null;
  const rows: Ranked[] = [
    ...eligible,
    ...base
      .filter((q) => !q.eligible && q.reason !== "whitelist")
      .sort((a, b) => b.shares - a.shares),
    ...base.filter((q) => q.reason === "whitelist"),
  ];
  const others = open.filter((q) => q !== best);
  const worst = best && others.length ? others.reduce((a, b) => (b.shares < a.shares ? b : a)) : null;
  const gapUsd = best && second ? value(best.shares - second.shares) : null;
  const spreadUsd =
    best && worstEligible && worstEligible !== best ? value(best.shares - worstEligible.shares) : null;
  const costUsd = best && worst ? Math.max(0, value(best.shares - worst.shares)) : null;
  return {
    rows,
    best,
    second,
    worst,
    gapUsd,
    spreadUsd,
    costUsd,
    close: costUsd !== null && !!best && open.every((q) => q.eligible) && costUsd < (best.amount * LIMITS.closePct) / 100,
  };
}
/** Price at an order size from three hourly buckets ($1K, $10K, $50K), log-interpolated. Outside the range there is no estimate. */
export function interpolate(prices: (number | null)[], amount: number) {
  if (!Number.isFinite(amount) || amount < 1000 || amount > 50000) return null;
  const points = [1000, 10000, 50000],
    exact = points.indexOf(amount);
  if (exact >= 0) { const p = prices[exact]; return p != null && Number.isFinite(p) && p > 0 ? p : null; }
  const i = amount < 10000 ? 0 : 1,
    a = prices[i],
    b = prices[i + 1];
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return null;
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
export * from "./jupiter";

export * from "./units";
