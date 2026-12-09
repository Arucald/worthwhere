/** Timestamped Solana mint units. Amounts submitted to Jupiter are always raw atoms. */
export type MintUnits = {
  decimals: number; multiplier: number; nextMultiplier: number; effectiveAt: number;
  checkedAt: string; slot: number;
};
export const UNIT_MAX_AGE_MS = 2 * 60 * 60 * 1000;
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
