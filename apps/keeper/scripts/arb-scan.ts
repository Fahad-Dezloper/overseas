/**
 * Print current USDC loops on Stellar MAINNET (read-only: Horizon path finding, nothing is sent).
 * Usage: pnpm --filter @orbitfx/keeper arb:scan
 */
import { Horizon } from "@stellar/stellar-sdk";
import { MAINNET_PIVOTS, MAINNET_USDC, scanLoops } from "@orbitfx/sdk";
import { config } from "../src/lib/env.js";

const reports = await scanLoops(new Horizon.Server(config.mainnet.horizonUrl), MAINNET_USDC, MAINNET_PIVOTS);
for (const r of reports) {
  const b = r.best;
  console.log(
    `${r.pivot.padEnd(6)} best ${b ? `${b.returnBps.toFixed(1).padStart(8)} bps at ${b.size} USDC via USDC→${b.path.join("→")}→USDC (profit ${b.profit.toFixed(4)})` : "no route"}  max profitable size: ${r.maxProfitableSize || "none"}`,
  );
}
