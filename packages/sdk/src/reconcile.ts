/**
 * Vault accounting check: every USDC unit the exchange holds belongs to exactly one bucket,
 * `token.balance(exchange) == vault_assets + collateral + escrow + protocol_fees`.
 */
import { exchangeClient, tokenClient, type Network } from "./clients.js";
import type { Balances } from "./generated/exchange/index.js";
import { view } from "./tx.js";

export interface Reconciliation {
  /** USDC held by the exchange contract. */
  held: bigint;
  /** Sum of the exchange's internal buckets. */
  accounted: bigint;
  /** held − accounted; 0 when the books reconcile to the stroop. */
  difference: bigint;
  balances: Balances;
}

export function reconcile(balances: Balances, held: bigint): Reconciliation {
  const accounted = balances.vault_assets + balances.collateral + balances.escrow + balances.protocol_fees;
  return { held, accounted, difference: held - accounted, balances };
}

export async function readReconciliation(net: Network, exchangeId: string, usdcId: string): Promise<Reconciliation> {
  const token = await tokenClient(net, usdcId);
  const ex = exchangeClient(net, exchangeId);
  // Read both in one simulation round-trip each, as close together as possible.
  const [balances, held] = await Promise.all([view("balances", () => ex.balances()), view("balance", () => token.balance({ id: exchangeId }))]);
  return reconcile(balances, held);
}
