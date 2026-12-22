import { describe, expect, it } from "vitest";
import type { Exchange, MarketParams } from "@orbitfx/sdk";
import { Book } from "./book.js";
import { fillable, positionAction, triggered, type MarketView } from "./decide.js";

const T = "GDOYV7VMJFOPMFZ673V4MAZ3UNW3L2VAOZDRFKDNZQVUO6HSFXXPBZS4";
const P = 100_000_000_000_000n; // 1.0
const USDC = 10_000_000n;

describe("Book", () => {
  it("tracks orders and positions through their lifecycle", () => {
    const b = new Book();
    b.apply({ name: "OrderCreated", data: { trader: T, market: "EUR", order_id: 1n, created_at: 100n } });
    b.apply({ name: "OrderCreated", data: { trader: T, market: "EUR", order_id: 3n, created_at: 120n } });
    expect([...b.orders.keys()]).toEqual([1n, 3n]);
    b.apply({ name: "PositionOpened", data: { trader: T, market: "EUR", position_id: 2n, order_id: 1n } });
    b.apply({ name: "OrderCancelled", data: { trader: T, order_id: 3n, reason: 1 } });
    expect(b.orders.size).toBe(0);
    expect(b.dirty.has(2n)).toBe(true);
    b.dirty.clear();
    b.apply({ name: "CloseRequested", data: { trader: T, position_id: 2n } });
    expect(b.dirty.has(2n)).toBe(true);
    b.apply({ name: "PositionClosed", data: { trader: T, market: "EUR", position_id: 2n } });
    expect(b.positions.size).toBe(0);
    expect(b.dirty.size).toBe(0);
  });

  it("ignores updates for positions it does not track", () => {
    const b = new Book();
    b.apply({ name: "TriggersSet", data: { trader: T, position_id: 9n } });
    expect(b.dirty.size).toBe(0);
  });
});

describe("decisions", () => {
  const params: MarketParams = {
    max_leverage: 25, min_collateral: 10n * USDC, open_fee_bps: 5, close_fee_bps: 5, maintenance_margin_bps: 50,
    liquidation_fee_bps: 25, max_oi_long: 10n ** 13n, max_oi_short: 10n ** 13n, borrow_rate: 0n, funding_factor: 0n, max_profit_bps: 90_000,
  };
  const side = { size: 0n, units: 0n, collateral: 0n, max_profit: 0n };
  const state = { long: side, short: side, borrow_index: 0n, funding_index: 0n, last_accrual: 0n };
  const pos = (over: Partial<Exchange.Position> = {}): Exchange.Position => ({
    id: 7n, trader: T, market: "EUR", is_long: true, size: 2_000n * USDC, collateral: 100n * USDC, entry_price: P, units: 0n,
    max_profit: 900n * USDC, borrow_index: 0n, funding_index: 0n, opened_at: 0n, tp: 0n, sl: 0n, trigger_set_at: 1_000n,
    close_at: 0n, close_acceptable: 0n, close_exec_fee: 0n, trigger_fee: 0n, ...over,
  });
  const view = (price: bigint, timestamp = 1_300, lastRound = timestamp): MarketView => ({ params, state, quote: { price, timestamp }, lastRound });

  it("fills only on a round strictly after the request", () => {
    expect(fillable(1_000, 1_000)).toBe(false);
    expect(fillable(1_000, 1_200)).toBe(true);
    expect(fillable(1_000, undefined)).toBe(false);
  });

  it("liquidates a 20x long after a 5% drop, not after 1%", () => {
    expect(positionAction(pos(), view((P * 95n) / 100n))).toEqual({ kind: "liquidate", id: 7n });
    expect(positionAction(pos(), view((P * 99n) / 100n))).toBeNull();
  });

  it("fires TP/SL only on rounds after the trigger was set", () => {
    const p = pos({ tp: (P * 101n) / 100n, sl: (P * 98n) / 100n });
    expect(positionAction(p, view((P * 102n) / 100n))).toEqual({ kind: "execute_trigger", id: 7n });
    expect(positionAction(p, view((P * 102n) / 100n, 1_000))).toBeNull();
    expect(triggered({ is_long: false, tp: (P * 99n) / 100n, sl: 0n }, (P * 98n) / 100n)).toBe(true);
    expect(triggered({ is_long: false, tp: 0n, sl: (P * 101n) / 100n }, P)).toBe(false);
  });

  it("executes a close request once the next round exists, even if the adapter quote is stale", () => {
    const p = pos({ close_at: 1_100n });
    expect(positionAction(p, { params, state, lastRound: 1_200 })).toEqual({ kind: "execute_close", id: 7n });
    expect(positionAction(p, { params, state, lastRound: 1_100 })).toBeNull();
  });
});
