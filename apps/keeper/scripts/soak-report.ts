/**
 * Soak verdict for a run of the whole stack: activity since a ledger (orders, fills, refunds,
 * closes, liquidations), stuck orders, liquidation shortfall (bad debt) and the vault
 * reconciliation. Exits non-zero if anything is stuck, unreconciled or under-reserved.
 * Usage: pnpm --filter @orbitfx/keeper soak:report <startLedger>
 */
import { ExchangeEvents, exchangeClient, readReconciliation, view, type Exchange } from "@orbitfx/sdk";
import { activityReport } from "../src/keeper/report.js";
import { config, testnetServer } from "../src/lib/env.js";

const startLedger = Number(process.argv[2]);
if (!startLedger) throw new Error("usage: soak-report <startLedger>");
const server = testnetServer();
const events: Exchange.ContractEvent[] = [];
let first = 0;
let last = 0;
await new ExchangeEvents(server, config.testnet, config.contracts.exchange).drain({ startLedger }, (p) => {
  for (const e of p.events) {
    events.push(e.event);
    first ||= e.closedAt;
    last = e.closedAt;
  }
});
const report = activityReport(events, Math.floor(Date.now() / 1000), 600);
const r = await readReconciliation(config.testnet, config.contracts.exchange, config.contracts.usdc);
const vault = await view("vault", () => exchangeClient(config.testnet, config.contracts.exchange).vault());
const ok = report.stuck.length === 0 && report.shortfall === 0n && r.difference === 0n && vault.assets >= vault.reserved;
console.log(
  JSON.stringify(
    {
      window: { startLedger, minutes: Math.round((last - first) / 60), events: events.length },
      ...report,
      reconciliation: { held: r.held, ...r.balances, accounted: r.accounted, difference: r.difference },
      vault: { assets: vault.assets, nav: vault.nav, reserved: vault.reserved, traderPnl: vault.trader_pnl },
      ok,
    },
    (_k, v) => (typeof v === "bigint" ? v.toString() : v),
    2,
  ),
);
process.exit(ok ? 0 : 1);
