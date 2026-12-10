/** Timestamped Solana mint units. Amounts submitted to Jupiter are always raw atoms. */
export type MintUnits = {
  decimals: number; multiplier: number; nextMultiplier: number; effectiveAt: number;
  checkedAt: string; slot: number;
};
/** Multiplier changes are scheduled onchain ahead of time (nextMultiplier, effectiveAt) and paused around activation, so a 3-day-old check stays usable when the scheduled refresh runs late. */
export const UNIT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
export function parseMintUnits(account: any, slot: number, checkedAt: string): MintUnits {
  const info = account?.data?.parsed?.info;
  if (account?.data?.parsed?.type !== "mint" || !Number.isInteger(info?.decimals) || info.decimals < 0 || info.decimals > 18)
    throw new Error("Invalid mint account");
  const extensions = info.extensions ?? [];
  if (extensions.some((e: any) => e.extension === "pausableConfig" && e.state?.paused)) throw new Error("Mint paused");
  const ext = extensions.find((e: any) => e.extension === "scaledUiAmountConfig");
  const u = { decimals: info.decimals, multiplier: ext ? Number(ext.state.multiplier) : 1,
    nextMultiplier: ext ? Number(ext.state.newMultiplier) : 1,
    effectiveAt: ext ? Number(ext.state.newMultiplierEffectiveTimestamp) : 0, checkedAt, slot };
  if (![u.multiplier, u.nextMultiplier].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isFinite(u.effectiveAt) || !Number.isFinite(Date.parse(checkedAt))) throw new Error("Invalid mint units");
  return u;
}
export function unitScale(u: MintUnits, now = Date.now()): number {
  if (!u || ![u.multiplier, u.nextMultiplier].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isFinite(u.effectiveAt) || !Number.isInteger(u.decimals) || u.decimals < 0 || u.decimals > 18 ||
      !Number.isFinite(Date.parse(u.checkedAt)) || now - Date.parse(u.checkedAt) > UNIT_MAX_AGE_MS || Date.parse(u.checkedAt) > now + 60000)
    throw new Error("Mint units unavailable or stale");
  return now >= u.effectiveAt * 1000 ? u.nextMultiplier : u.multiplier;
}

/** Display conversions remain available; only new quotes/orders pause around known activations. */
export const UNIT_ACTIVATION_PAUSE_MS = 15 * 60 * 1000;
export function unitsTransition(u: MintUnits | undefined, now = Date.now()): boolean {
  return !!u && Number.isFinite(u.effectiveAt) && u.effectiveAt > 0 && Math.abs(now - u.effectiveAt * 1000) <= UNIT_ACTIVATION_PAUSE_MS;
}
export function assertUnitsTradable(u: MintUnits, now = Date.now()): number {
  const scale = unitScale(u, now);
  if (unitsTransition(u, now)) throw new Error("Mint units activation in progress");
  return scale;
}
