/**
 * Command-line comparison, the same call the MCP tool and the site make:
 *   npx tsx scripts/compare.ts AAPL 10000
 * Prints JSON. Keyless.
 */
import { compare } from "../packages/agent/compare";

const [symbol, amount] = process.argv.slice(2);
if (!symbol || !amount) {
  console.error("usage: npx tsx scripts/compare.ts <SYMBOL> <AMOUNT_USDC>");
  process.exit(2);
}
compare(symbol, Number(amount))
  .then((r) => console.log(JSON.stringify(r, null, 2)))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
