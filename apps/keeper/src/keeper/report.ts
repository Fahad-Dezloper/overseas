/** Pure summary of exchange activity over a window of events (soak runs, checkpoints). */
import type { Exchange } from "@orbitfx/sdk";

const KIND = ["close", "takeProfit", "stopLoss", "liquidation"] as const;
const REFUND = ["", "slippage", "marketClosed", "paused", "limits", "cancelled"] as const;

export interface ActivityReport {
  ordersCreated: number;
  filled: number;
  refunded: Record<string, number>;
  /** Orders created in the window and still pending `stuckAfter` seconds after creation. */
  stuck: bigint[];
  closed: Record<(typeof KIND)[number], number>;
  /** Loss beyond collateral on liquidations: what the vault failed to collect (bad debt). */
  shortfall: bigint;
  /** Largest gap between a request and the round it filled at, in seconds. */
  maxFillDelay: number;
}

export function activityReport(events: Exchange.ContractEvent[], now: number, stuckAfter: number): ActivityReport {
  const created = new Map<bigint, number>();
  const collateral = new Map<bigint, bigint>();
  const handled = new Set<bigint>();
  const r: ActivityReport = { ordersCreated: 0, filled: 0, refunded: {}, stuck: [], closed: { close: 0, takeProfit: 0, stopLoss: 0, liquidation: 0 }, shortfall: 0n, maxFillDelay: 0 };
  for (const e of events) {
    switch (e.name) {
      case "OrderCreated":
        r.ordersCreated++;
        created.set(e.data.order_id!, Number(e.data.created_at));
        break;
      case "PositionOpened": {
        handled.add(e.data.order_id!);
        collateral.set(e.data.position_id!, e.data.collateral!);
        r.filled++;
        const at = created.get(e.data.order_id!);
        if (at !== undefined) r.maxFillDelay = Math.max(r.maxFillDelay, Number(e.data.oracle_ts) - at);
        break;
      }
      case "OrderCancelled": {
        handled.add(e.data.order_id!);
        const why = REFUND[e.data.reason ?? 0] || `reason${e.data.reason}`;
        r.refunded[why] = (r.refunded[why] ?? 0) + 1;
        break;
      }
      case "PositionClosed": {
        const kind = KIND[e.data.kind ?? 0] ?? "close";
        r.closed[kind]++;
        const c = collateral.get(e.data.position_id!);
        if (kind === "liquidation" && c !== undefined && -e.data.pnl! > c) r.shortfall += -e.data.pnl! - c;
        break;
      }
      default:
        break;
    }
  }
  for (const [id, at] of created) if (!handled.has(id) && now - at > stuckAfter) r.stuck.push(id);
  return r;
}
