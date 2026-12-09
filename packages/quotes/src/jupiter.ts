/** Jupiter Ultra order quotes. Keyless; used both in the browser and in the hourly refresh script. */
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const JUPITER = "https://lite-api.jup.ag/ultra/v1/order";
export type Leg = {
  inAmount: number;
  outAmount: number;
  outAmountRaw: string;
  router: string;
  route: string[];
  requestId: string | null;
  priceImpactPct: number | null;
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
    const url = `${JUPITER}?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw}`;
    let res: Response;
    try {
      res = await fetchImpl(url, { signal: ctl.signal });
    } catch (e) {
      if (ctl.signal.aborted && ctl.signal.reason === "timeout")
        throw new QuoteError("timeout", "no answer in time");
      if (ctl.signal.aborted) throw e;
      throw new QuoteError("network", String(e));
    }
    if (!res.ok) throw new QuoteError("http", `HTTP ${res.status}`);
    const j: any = await res.json();
    if (!j || j.error || j.errorCode ||
        !/^\d+$/.test(String(j.inAmount)) || !/^\d+$/.test(String(j.outAmount)) ||
        BigInt(j.inAmount) !== amountRaw || BigInt(j.outAmount) <= 0n ||
        !Number.isFinite(Number(j.outAmount)) ||
        (j.inputMint && j.inputMint !== inputMint) || (j.outputMint && j.outputMint !== outputMint))
      throw new QuoteError("no-route", String(j?.error ?? "invalid quote"));
    return {
      inAmount: Number(j.inAmount),
      outAmount: Number(j.outAmount),
      outAmountRaw: String(j.outAmount),
      router: String(j.router ?? ""),
      route: (j.routePlan ?? [])
        .map((r: any) => r?.swapInfo?.label)
        .filter(Boolean),
      requestId: j.requestId ?? null,
      priceImpactPct: j.priceImpactPct != null ? Number(j.priceImpactPct) : null,
      raw: j,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
export type Version = { iss: string; mint: string; dec: number };
export type BuyQuote = {
  issuer: string;
  mint: string;
  tokens: number;
  price: number;
  back: number | null;
  roundTripPct: number | null;
  buy: Leg;
  sell: Leg | null;
};
/** Buys with `usd` USDC, then asks what selling the same tokens straight back would return. */
export async function quoteBuy(v: Version, usd: number, o: Opts = {}): Promise<BuyQuote> {
  const buy = await order(USDC, v.mint, BigInt(Math.round(usd * 1e6)), o);
  const tokens = buy.outAmount / 10 ** v.dec;
  let sell: Leg | null = null;
  try {
    sell = await order(v.mint, USDC, BigInt(buy.outAmountRaw), o);
  } catch (e) {
    if (e instanceof QuoteError) sell = null;
    else throw e;
  }
  const back = sell ? sell.outAmount / 1e6 : null;
  return {
    issuer: v.iss,
    mint: v.mint,
    tokens,
    price: usd / tokens,
    back,
    roundTripPct: back === null ? null : (1 - back / usd) * 100,
    buy,
    sell,
  };
}
/** Sells `tokens` of an issuer's token for USDC. */
export async function quoteSell(v: Version, tokens: number, o: Opts = {}) {
  const scaled = tokens * 10 ** v.dec;
  const nearest = Math.round(scaled);
  // Division into display units can land one floating-point ULP below an integer.
  const atoms = Math.abs(scaled - nearest) <= Math.abs(scaled) * Number.EPSILON
    ? nearest : Math.floor(scaled);
  const raw = BigInt(atoms);
  const leg = await order(v.mint, USDC, raw, o);
  const usd = leg.outAmount / 1e6;
  return { issuer: v.iss, mint: v.mint, tokens, usd, price: usd / tokens, leg };
}
