import { isAddress } from "viem";
import { describe, expect, it } from "vitest";
import { assetsOf } from "./assets";
import { readRound } from "./reference";
import { parseBars } from "./server/kraken";
import { tickPrice } from "./ticks";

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

describe("Kraken", () => {
  const bar = [1798211400, "1.0689", "1.0691", "1.0688", "1.0690", "1.0689", "100", 3] as [number, string, string, string, string, string, string, number];

  it("reads bars with the volume in dollars", () => {
    expect(parseBars({ error: [], result: { EURCUSD: [bar], last: 1 } })).toEqual([{ time: 1798211400, open: 1.0689, high: 1.0691, low: 1.0688, close: 1.069, volume: 106.89999999999999 }]);
  });

  it("refuses an answer without bars", () => {
    expect(() => parseBars({ error: ["EGeneral:Too many requests"] })).toThrow("Too many requests");
  });

  it("refuses numbers that make no sense", () => {
    expect(() => parseBars({ result: { X: [[...bar.slice(0, 3), "0", ...bar.slice(4)] as typeof bar] } })).toThrow("could not be read");
  });

  it("takes the price only from price messages", () => {
    expect(tickPrice({ channel: "ticker", data: [{ bid: 1, ask: 3 }] })).toBe(2);
    expect(tickPrice({ channel: "heartbeat" })).toBeNull();
  });
});
