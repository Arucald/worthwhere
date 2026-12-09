import type { Ranked } from "./index";
export type Lot = {
  id: string;
  symbol: string;
  issuer: string;
  units: number;
  cost: number;
};
export type Entry = {
  id: string;
  symbol: string;
  issuer: string;
  units: number;
  cash: number;
  side: "buy" | "sell";
  time: string;
};
export type Ledger = { lots: Lot[]; history: Entry[] };
export function buyLot(ledger: Ledger, symbol: string, q: Ranked): Ledger {
  if (
    !q.eligible ||
    !Number.isFinite(q.amount) ||
    q.amount < 1000 ||
    q.amount > 50000 ||
    !Number.isFinite(q.shares) ||
    q.shares <= 0
  )
    throw new Error("Invalid simulated buy");
  const id = crypto.randomUUID(),
    lot = { id, symbol, issuer: q.issuer, units: q.shares, cost: q.amount };
  return {
    lots: [...ledger.lots, lot],
    history: [
      {
        id,
        symbol,
        issuer: q.issuer,
        units: q.shares,
        cash: q.amount,
        side: "buy",
        time: new Date().toISOString(),
      },
      ...ledger.history,
    ],
  };
}
export function sellLot(ledger: Ledger, id: string, price: number): Ledger {
  const lot = ledger.lots.find((l) => l.id === id);
  if (!lot) throw new Error("No simulated holding");
  if (!Number.isFinite(price) || price <= 0)
    throw new Error("Invalid sell price");
  return {
    lots: ledger.lots.filter((l) => l.id !== id),
    history: [
      {
        id: crypto.randomUUID(),
        symbol: lot.symbol,
        issuer: lot.issuer,
        units: lot.units,
        cash: lot.units * price,
        side: "sell",
        time: new Date().toISOString(),
      },
      ...ledger.history,
    ],
  };
}
