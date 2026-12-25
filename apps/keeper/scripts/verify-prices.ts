/**
 * Relayer checkpoint: for each market and each of the last N oracle rounds, compare the testnet
 * oracle's stored price with Reflector mainnet's price for the same round (read-only).
 * Usage: pnpm --filter @overseas/keeper verify:prices [rounds=12]
 */
import { ORACLE_RESOLUTION, oracleClient, view } from "@overseas/sdk";
import { config } from "../src/lib/env.js";
import { PRIMARY_FEEDS, testnetAsset } from "../src/relayer/feeds.js";

const rounds = Number(process.argv[2] ?? 12);
const testnet = oracleClient(config.testnet, config.contracts.testOracle);
const now = Math.floor(Date.now() / 1000 / ORACLE_RESOLUTION) * ORACLE_RESOLUTION;
let compared = 0;
let mismatched = 0;
let missing = 0;

for (const feed of PRIMARY_FEEDS) {
  const mainnet = oracleClient(config.mainnet, feed.oracle);
  for (let i = 0; i < rounds; i++) {
    const ts = BigInt(now - i * ORACLE_RESOLUTION);
    const [t, m] = await Promise.all([
      view("price", () => testnet.price({ asset: testnetAsset(feed.market), timestamp: ts })),
      view("price", () => mainnet.price({ asset: feed.asset, timestamp: ts })),
    ]);
    if (!t) {
      missing++;
      continue;
    }
    compared++;
    const ok = !!m && m.price === t.price;
    if (!ok) mismatched++;
    console.log(`${feed.market.padEnd(4)} ${new Date(Number(ts) * 1000).toISOString()} testnet=${t.price} mainnet=${m?.price ?? "-"} ${ok ? "OK" : "MISMATCH"}`);
  }
}
console.log(JSON.stringify({ rounds, compared, mismatched, notRelayed: missing }));
process.exit(mismatched > 0 ? 1 : 0);
