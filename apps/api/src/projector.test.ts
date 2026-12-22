import { describe, expect, it } from "vitest";
import type { Exchange, IndexedEvent } from "@orbitfx/sdk";
import { openDb } from "./db.js";
import { project } from "./projector.js";

const T = "GDOYV7VMJFOPMFZ673V4MAZ3UNW3L2VAOZDRFKDNZQVUO6HSFXXPBZS4";
let seq = 0;
const ev = (event: Exchange.ContractEvent): IndexedEvent => ({ id: String(++seq).padStart(6, "0"), ledger: seq, closedAt: 1000 + seq, txHash: `tx${seq}`, event });

describe("project", () => {
  it("follows an order to a filled position, a close and its trades (from the testnet e2e run)", () => {
    const db = openDb(":memory:");
    project(db, ev({ name: "OrderCreated", data: { trader: T, market: "EUR", order_id: 1n, is_long: true, collateral: 1_000_000_000n, size: 20_000_000_000n, acceptable_price: 110_000_000_000_000n, created_at: 1797940457n } }));
    project(db, ev({ name: "PositionOpened", data: { trader: T, market: "EUR", position_id: 2n, order_id: 1n, is_long: true, size: 20_000_000_000n, collateral: 994_000_000n, entry_price: 108_200_000_000_000n, open_fee: 6_000_000n, oracle_ts: 1797940467n } }));
    const closed = ev({ name: "PositionClosed", data: { trader: T, market: "EUR", position_id: 2n, kind: 0, exit_price: 108_800_000_000_000n, pnl: 110_905_730n, fees: 6_011_108n, payout: 1_098_894_622n, oracle_ts: 1797940501n } });
    project(db, closed);
    expect(project(db, closed)).toBe(false); // idempotent

    expect(db.prepare("SELECT status, position_id FROM orders").get()).toEqual({ status: "filled", position_id: "2" });
    expect(db.prepare("SELECT status, pnl, payout FROM positions").get()).toEqual({ status: "closed", pnl: "110905730", payout: "1098894622" });
    expect(db.prepare("SELECT kind, price FROM trades ORDER BY ts").all()).toEqual([
      { kind: "open", price: "108200000000000" },
      { kind: "close", price: "108800000000000" },
    ]);
  });

  it("marks refunded orders", () => {
    const db = openDb(":memory:");
    project(db, ev({ name: "OrderCreated", data: { trader: T, market: "XAU", order_id: 5n, is_long: false, collateral: 1n, size: 1n, acceptable_price: 1n, created_at: 1n } }));
    project(db, ev({ name: "OrderCancelled", data: { trader: T, order_id: 5n, reason: 1 } }));
    expect(db.prepare("SELECT status, reason FROM orders").get()).toEqual({ status: "refunded", reason: 1 });
  });
});
