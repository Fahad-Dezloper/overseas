/**
 * Checks the running API against the chain: every 5m candle's close must equal the test oracle's
 * stored round for that timestamp (read by simulation, independently of the indexer).
 * Usage: pnpm --filter @orbitfx/api verify:candles   (API must be running)
 */
import { MARKETS, oracleClient, TESTNET, view, NETWORKS } from "@orbitfx/sdk";
import { config } from "../src/config.js";

const base = process.env.API_URL ?? `http://localhost:${config.port}`;
const oracle = oracleClient(NETWORKS.testnet, TESTNET.contracts.testOracle);
let compared = 0;
let mismatched = 0;
for (const { id } of MARKETS) {
  const { candles } = (await (await fetch(`${base}/candles/${id}?tf=5m`)).json()) as { candles: { t: number; c: string }[] };
  for (const k of candles.slice(-6)) {
    const onChain = await view("price", () => oracle.price({ asset: { tag: "Other", values: [id] }, timestamp: BigInt(k.t) }));
    const ok = onChain?.price.toString() === k.c;
    compared++;
    if (!ok) mismatched++;
    console.log(`${id.padEnd(4)} ${new Date(k.t * 1000).toISOString()} api ${k.c} chain ${onChain?.price ?? "none"} ${ok ? "ok" : "MISMATCH"}`);
  }
}
console.log(`${compared} candles compared, ${mismatched} mismatched`);
process.exit(mismatched ? 1 : 0);
