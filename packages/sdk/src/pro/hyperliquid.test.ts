import { describe, expect, it } from "vitest";
import { averageFill, estimatePerp, takerFeeRate, type OrderBook, type PerpSpec } from "./hyperliquid.js";

const spec: PerpSpec = { maxLeverage: 25, szDecimals: 4, deployerFeeScale: 1, growthMode: false };
const book: OrderBook = {
  bids: [{ px: 99, sz: 10 }, { px: 98, sz: 10 }],
  asks: [{ px: 101, sz: 10 }, { px: 102, sz: 10 }],
};

describe("Hyperliquid order estimates", () => {
  it("applies the documented fee scaling", () => {
    expect(takerFeeRate({ deployerFeeScale: 1, growthMode: false })).toBeCloseTo(0.0009, 10);
    expect(takerFeeRate({ deployerFeeScale: 1, growthMode: true })).toBeCloseTo(0.00009, 10);
    expect(takerFeeRate({ deployerFeeScale: 0.5, growthMode: false })).toBeCloseTo(0.000675, 10);
  });

  it("walks the book and refuses what it cannot fill", () => {
    expect(averageFill(book.asks, 15)).toBeCloseTo((10 * 101 + 5 * 102) / 15, 10);
    expect(averageFill(book.asks, 20)).toBeCloseTo(101.5, 10);
    expect(averageFill(book.asks, 20.1)).toBeNull();
    expect(averageFill(book.asks, 0)).toBeNull();
  });

  it("puts equity exactly at maintenance margin at the liquidation price", () => {
    for (const long of [true, false]) {
      const e = estimatePerp(book, spec, { long, margin: 100, leverage: 5 })!;
      const equity = 100 - e.openFee + (long ? 1 : -1) * (e.liquidation! - e.entry) * e.size;
      expect(equity).toBeCloseTo((e.liquidation! * e.size) / (2 * spec.maxLeverage), 8);
      expect(long ? e.liquidation! < e.entry : e.liquidation! > e.entry).toBe(true);
      expect(e.impact).toBeCloseTo(e.size, 8); // one dollar from the mid on each side
    }
  });

  it("rounds size down and rejects impossible orders", () => {
    expect(estimatePerp(book, { ...spec, szDecimals: 0 }, { long: true, margin: 199, leverage: 1 })!.size).toBe(1);
    expect(estimatePerp(book, { ...spec, szDecimals: 0 }, { long: true, margin: 50, leverage: 1 })).toBeNull();
    expect(estimatePerp(book, spec, { long: true, margin: 100, leverage: 26 })).toBeNull();
    expect(estimatePerp({ bids: [], asks: [] }, spec, { long: true, margin: 100, leverage: 5 })).toBeNull();
    expect(estimatePerp(book, spec, { long: true, margin: 100, leverage: 1 })!.liquidation).toBeGreaterThan(0);
  });
});
