import { assertUnitsTradable, type MintUnits } from "./units";
/** Jupiter Ultra order quotes. Keyless; used both in the browser and in the hourly refresh script. */
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const JUPITER = "https://lite-api.jup.ag/ultra/v1/order";
/**
 * Jupiter is retiring the keyless lite-api host in favour of api.jup.ag (keyless there at a low rate).
 * If lite-api stops answering with a gateway status, every later request in this page or script uses the new host.
 */
export const JUPITER_FALLBACK = "https://api.jup.ag/ultra/v1/order";
let host = JUPITER;
const RETIRED = new Set([401, 403, 404, 410, 426]);
export type Leg = {
  inAmount: number;
  outAmount: number;
  outAmountRaw: string;
  router: string;
  route: string[];
  requestId: string | null;
  priceImpactPct: number | null;
  /** When this answer arrived (ms). Buy and sell-back are two separate requests, so they have two times. */
  at: number;
  /** Cost evidence, not an all-in executable cost estimate. Null means unknown. */
  costs: { minimumOutRaw: string | null; slippageBps: number | null; priceImpactPercent: number | null;
    feeBps: number | null; feeMint: string | null; walletCostsKnown: boolean;
    signatureLamports: number | null; priorityLamports: number | null; rentLamports: number | null };
  raw: unknown;
};
export class QuoteError extends Error {
  constructor(
    public kind: "timeout" | "http" | "no-route" | "network",
    message: string,
  ) {
    super(message);
  }
}
type Opts = { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch };
export async function order(
  inputMint: string,
  outputMint: string,
  amountRaw: bigint,
  { signal, timeoutMs = 6000, fetchImpl = fetch }: Opts = {},
): Promise<Leg> {
  if (amountRaw <= 0n) throw new QuoteError("no-route", "amount must be positive");
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort("timeout"), timeoutMs);
  const stop = () => ctl.abort("cancel");
  signal?.addEventListener("abort", stop);
  try {
    const query = `?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw}`;
    let res: Response;
    try {
      res = await fetchImpl(host + query, { signal: ctl.signal });
      if (host === JUPITER && RETIRED.has(res.status)) {
        host = JUPITER_FALLBACK;
        res = await fetchImpl(host + query, { signal: ctl.signal });
      }
    } catch (e) {
      if (ctl.signal.aborted && ctl.signal.reason === "timeout")
        throw new QuoteError("timeout", "no answer in time");
      if (ctl.signal.aborted) throw e;
      throw new QuoteError("network", String(e));
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null) as any;
      const noRoute = /no.*route|not.*tradable|could not find/i.test(String(body?.error ?? body?.message ?? ""));
      throw new QuoteError(noRoute ? "no-route" : "http", `HTTP ${res.status}${noRoute ? ": no route" : ""}`);
    }
    const j: any = await res.json();
    if (!j || j.error || j.errorCode ||
        !/^\d+$/.test(String(j.inAmount)) || !/^\d+$/.test(String(j.outAmount)) ||
        BigInt(j.inAmount) !== amountRaw || BigInt(j.outAmount) <= 0n ||
        !Number.isFinite(Number(j.outAmount)) ||
        (j.inputMint && j.inputMint !== inputMint) || (j.outputMint && j.outputMint !== outputMint))
      throw new QuoteError("no-route", String(j?.error ?? "invalid quote"));
    const number = (v: unknown) => v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
    const walletCostsKnown = typeof j.transaction === "string" && j.transaction.length > 0;
    const min = /^\d+$/.test(String(j.otherAmountThreshold)) && BigInt(j.otherAmountThreshold) > 0n && BigInt(j.otherAmountThreshold) <= BigInt(j.outAmount) ? String(j.otherAmountThreshold) : null;
    return {
      inAmount: Number(j.inAmount),
      outAmount: Number(j.outAmount),
      outAmountRaw: String(j.outAmount),
      router: String(j.router ?? ""),
      route: (j.routePlan ?? [])
        .map((r: any) => r?.swapInfo?.label)
        .filter(Boolean),
      requestId: j.requestId ?? null,
      at: Date.now(),
      priceImpactPct: j.priceImpactPct != null ? Number(j.priceImpactPct) : null,
      costs: { minimumOutRaw: min, slippageBps: number(j.slippageBps),
        priceImpactPercent: number(j.priceImpact) ?? (number(j.priceImpactPct) === null ? null : Number(j.priceImpactPct) * 100),
        feeBps: number(j.feeBps), feeMint: typeof j.feeMint === "string" ? j.feeMint : null, walletCostsKnown,
        signatureLamports: walletCostsKnown ? number(j.signatureFeeLamports) : null,
        priorityLamports: walletCostsKnown ? number(j.prioritizationFeeLamports) : null,
        rentLamports: walletCostsKnown ? number(j.rentFeeLamports) : null },
      raw: j,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
export type Version = { iss: string; mint: string; dec: number; units?: MintUnits };
export type BuyQuote = {
  issuer: string;
  mint: string;
  tokens: number;
  multiplier: number;
  price: number;
  back: number | null;
  roundTripPct: number | null;
  buy: Leg;
  sell: Leg | null;
};
/** Buys with `usd` USDC, then asks what selling the same tokens straight back would return. */
export async function quoteBuy(v: Version, usd: number, o: Opts = {}): Promise<BuyQuote> {
  if (!Number.isFinite(usd) || usd <= 0 || !Number.isSafeInteger(Math.round(usd * 1e6))) throw new QuoteError("no-route", "invalid amount");
  const multiplier = v.units ? assertUnitsTradable(v.units) : 1;
  if (v.units && v.units.decimals !== v.dec) throw new QuoteError("no-route", "mint decimals mismatch");
  const buy = await order(USDC, v.mint, BigInt(Math.round(usd * 1e6)), o);
  const tokens = buy.outAmount / 10 ** v.dec * multiplier;
  let sell: Leg | null = null;
  try {
    sell = await order(v.mint, USDC, BigInt(buy.outAmountRaw), o);
  } catch (e) {
    if (e instanceof QuoteError) sell = null;
    else throw e;
  }
  if (v.units && assertUnitsTradable(v.units) !== multiplier) throw new QuoteError("no-route", "mint units changed during quote");
  const back = sell ? sell.outAmount / 1e6 : null;
  return {
    issuer: v.iss,
    mint: v.mint,
    tokens,
    multiplier,
    price: usd / tokens,
    back,
    roundTripPct: back === null ? null : (1 - back / usd) * 100,
    buy,
    sell,
  };
}
/** Sells `tokens` of an issuer's token for USDC. */
export async function quoteSell(v: Version, tokens: number, o: Opts = {}) {
  if (!Number.isFinite(tokens) || tokens <= 0) throw new QuoteError("no-route", "invalid quantity");
  const multiplier = v.units ? assertUnitsTradable(v.units) : 1;
  if (v.units && v.units.decimals !== v.dec) throw new QuoteError("no-route", "mint decimals mismatch");
  const scaled = tokens / multiplier * 10 ** v.dec;
  if (!Number.isFinite(scaled) || scaled > Number.MAX_SAFE_INTEGER) throw new QuoteError("no-route", "quantity exceeds safe precision");
  const nearest = Math.round(scaled);
  // Division into display units can land one floating-point ULP below an integer.
  const atoms = Math.abs(scaled - nearest) <= Math.abs(scaled) * Number.EPSILON
    ? nearest : Math.floor(scaled);
  const raw = BigInt(atoms);
  const leg = await order(v.mint, USDC, raw, o);
  const usd = leg.outAmount / 1e6;
  const actualTokens = Number(raw) / 10 ** v.dec * multiplier;
  return { issuer: v.iss, mint: v.mint, tokens: actualTokens, usd, price: usd / actualTokens, leg };
}
