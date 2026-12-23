import { isAddress } from "viem";
import { describe, expect, it } from "vitest";
import { assetsOf } from "./assets";
import { readRound } from "./reference";
import { parseKlines } from "./server/binance";

describe("Chainlink prices", () => {
  const now = 1_800_000_000;
  it("reads a fresh price", () => {
    expect(readRound(356_898_586_331n, BigInt(now - 60), 86_400, now)).toEqual({ price: 3568.98586331, updatedAt: now - 60 });
  });
  it("ignores a price that is old, empty or negative", () => {
    expect(readRound(1n, BigInt(now - 3_600 - 3_601), 3_600, now)).toBeNull();
    expect(readRound(0n, BigInt(now), 3_600, now)).toBeNull();
    expect(readRound(-5n, BigInt(now), 3_600, now)).toBeNull();
    expect(readRound(5n, 0n, 3_600, now)).toBeNull();
  });
  it("covers every currency and gold, with valid addresses", () => {
    for (const a of assetsOf("mainnet").filter((x) => x.category !== "bond")) expect(a.feed && isAddress(a.feed.address), a.id).toBe(true);
  });
});

describe("Binance bars", () => {
  it("reads times in seconds and volume in dollars", () => {
    expect(parseKlines([[1798034400000, "3560.5", "3572.4", "3557.8", "3562.5", "1.78", 1798037999999, "6351.2"]])).toEqual([{ time: 1798034400, open: 3560.5, high: 3572.4, low: 3557.8, close: 3562.5, volume: 6351.2 }]);
  });
  it("refuses an answer that is empty or not numbers", () => {
    expect(() => parseKlines([])).toThrow();
    expect(() => parseKlines([[1, "x", "1", "1", "1", "1", 2, "1"]])).toThrow();
  });
});
