import type { Exchange } from "@orbitfx/sdk";
import { describe, expect, it } from "vitest";
import { activityReport } from "./report.js";

const ev = (name: string, data: Record<string, unknown>) => ({ name, data: { trader: "G", market: "EUR", ...data } }) as unknown as Exchange.ContractEvent;

describe("activityReport", () => {
  it("counts fills, refunds, closes and flags stuck orders", () => {
    const events = [
      ev("OrderCreated", { order_id: 1n, created_at: 1000n }),
      ev("OrderCreated", { order_id: 2n, created_at: 1000n }),
      ev("OrderCreated", { order_id: 3n, created_at: 1000n }),
      ev("PositionOpened", { order_id: 1n, position_id: 10n, collateral: 100n, oracle_ts: 1200n }),
      ev("OrderCancelled", { order_id: 2n, reason: 1 }),
      ev("PositionClosed", { position_id: 10n, kind: 1, pnl: 5n }),
    ];
    const r = activityReport(events, 2000, 600);
    expect(r).toMatchObject({ ordersCreated: 3, filled: 1, refunded: { slippage: 1 }, stuck: [3n], maxFillDelay: 200 });
    expect(r.closed.takeProfit).toBe(1);
  });

  it("measures liquidation shortfall beyond collateral", () => {
    const events = [ev("PositionOpened", { order_id: 1n, position_id: 10n, collateral: 100n, oracle_ts: 0n }), ev("PositionClosed", { position_id: 10n, kind: 3, pnl: -130n })];
    expect(activityReport(events, 0, 600).shortfall).toBe(30n);
  });
});
