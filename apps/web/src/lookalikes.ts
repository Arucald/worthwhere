import { useEffect, useState } from "react";

/**
 * How many tokens answer to the same ticker in Jupiter's public token search, and how many of them are not
 * one of the official issuer mints we list. Asked from the browser, once per ticker per page load.
 * A token counts as a lookalike when its symbol, letters only, is the ticker (or ticker + "x" / "on")
 * and its mint is not an official one. Unrelated results (other names) are not counted at all.
 */
export type Lookalikes = { query: string; shown: number; sameName: number; fakes: number; at: number; items: { id: string; official: boolean }[] };

const HOSTS = ["https://lite-api.jup.ag", "https://api.jup.ag"];
const cache = new Map<string, Promise<Lookalikes | null>>();

async function ask(tic: string, official: Set<string>): Promise<Lookalikes | null> {
  for (const host of HOSTS) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(`${host}/tokens/v2/search?query=${encodeURIComponent(tic)}`, { signal: ctl.signal });
      if (!r.ok) continue;
      const list: unknown = await r.json();
      if (!Array.isArray(list)) continue;
      const want = new Set([tic, tic + "X", tic + "ON"].map((s) => s.toUpperCase()));
      const same = list.filter((x) => typeof x?.symbol === "string" && want.has(String(x.symbol).toUpperCase().replace(/[^A-Z]/g, "")));
      const fakes = same.filter((x) => !official.has(String(x.id)));
      return { query: tic, shown: list.length, sameName: same.length, fakes: fakes.length, at: Date.now(), items: same.map((x) => ({ id: String(x.id), official: official.has(String(x.id)) })) };
    } catch {
      // try the next host
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

export function useLookalikes(tic: string, mints: string[]) {
  const [v, setV] = useState<Lookalikes | null>(null);
  const key = tic + "|" + mints.join(",");
  useEffect(() => {
    let off = false;
    setV(null);
    if (!cache.has(key)) cache.set(key, ask(tic, new Set(mints)));
    cache.get(key)!.then((x) => {
      if (!x) cache.delete(key);
      if (!off) setV(x);
    });
    return () => { off = true; };
  }, [key]);
  return v;
}
