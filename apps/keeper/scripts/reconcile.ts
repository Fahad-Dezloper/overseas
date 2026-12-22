/**
 * Accounting check: USDC held by the exchange equals vault assets + collateral + escrow + protocol
 * fees, and the vault's NAV is not below what open positions are owed (no bad debt).
 * Usage: pnpm --filter @orbitfx/keeper reconcile
 */
import { exchangeClient, readReconciliation, view } from "@orbitfx/sdk";
import { config } from "../src/lib/env.js";

const r = await readReconciliation(config.testnet, config.contracts.exchange, config.contracts.usdc);
const vault = await view("vault", () => exchangeClient(config.testnet, config.contracts.exchange).vault());
const out = {
  held: r.held,
  vaultAssets: r.balances.vault_assets,
  collateral: r.balances.collateral,
  escrow: r.balances.escrow,
  protocolFees: r.balances.protocol_fees,
  accounted: r.accounted,
  difference: r.difference,
  nav: vault.nav,
  traderPnl: vault.trader_pnl,
  reserved: vault.reserved,
  reserveCovered: vault.assets >= vault.reserved,
};
console.log(JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
process.exit(r.difference === 0n && vault.nav > 0n && vault.assets >= vault.reserved ? 0 : 1);
