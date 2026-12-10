import { parseMintUnits, type MintUnits } from "./units";
/** A failed metadata provider must not discard independently collected market data. */
export async function refreshMintUnits(mints: string[], opts: {
  fetchImpl?: typeof fetch; wait?: (ms: number) => Promise<void>; now?: () => number;
} = {}): Promise<{ units: Map<string, MintUnits>; warnings: string[]; attempts: number }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const wait = opts.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const now = opts.now ?? Date.now;
  const warnings: string[] = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchImpl("https://api.mainnet-beta.solana.com", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [mints, { encoding: "jsonParsed", commitment: "confirmed" }] }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rpc = await res.json();
      if (rpc.error || !Array.isArray(rpc.result?.value) || rpc.result.value.length !== mints.length || !Number.isSafeInteger(rpc.result.context?.slot)) throw new Error("Incomplete mint response");
      const checkedAt = new Date(now()).toISOString();
      const units = new Map<string, MintUnits>();
      for (let i = 0; i < mints.length; i++) {
        try { units.set(mints[i], parseMintUnits(rpc.result.value[i], rpc.result.context.slot, checkedAt)); }
        catch { warnings.push(`Mint unavailable or paused: ${mints[i]}`); }
      }
      return { units, warnings, attempts: attempt };
    } catch {
      warnings.push(`Mint metadata attempt ${attempt} failed`);
      if (attempt < 3) await wait(attempt * 1500);
    }
  }
  warnings.push("Mint metadata unavailable; preserving market data without live ordering for affected tokens");
  return { units: new Map(), warnings, attempts: 3 };
}
