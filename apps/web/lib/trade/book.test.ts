import { describe, expect, it } from "vitest";
import { assetOf } from "../assets";
import { NETWORKS } from "../config";
import { connect, dayStats, groupLevels, ladder, livePrice, mergeCandles, movingAverage, parseBook, recordTick, trimWicks, withLive, type Candle } from "./book";
import { limitCheck } from "./limit";
import { describeOperation, parseOffers } from "./orders";

const eurc = assetOf("mainnet", "EURC")!;

describe("order book", () => {
  it("reads bid amounts as USDC and ask amounts as the asset", () => {
    const b = parseBook({ bids: [{ price: "2.0", amount: "100" }, { price: "1.0", amount: "50" }], asks: [{ price: "4.0", amount: "10" }] });
    expect(b.bids).toEqual([{ price: 2, size: 50, total: 100 }, { price: 1, size: 50, total: 150 }]);
    expect(b.asks).toEqual([{ price: 4, size: 10, total: 40 }]);
    expect(b.mid).toBe(3);
    expect(b.spreadPct).toBeCloseTo(66.67, 1);
  });

  it("uses the only side there is, and nothing when it is empty", () => {
    expect(parseBook({ bids: [], asks: [{ price: "4", amount: "1" }] })).toMatchObject({ mid: 4, spreadPct: null });
    expect(parseBook({ bids: [], asks: [] }).mid).toBeNull();
  });
});

describe("candles", () => {
  const c = (time: number, open: number, high: number, low: number, close: number) => ({ time, open, high, low, close, volume: 1 });
  it("merges bars into longer ones", () => {
    expect(mergeCandles([c(0, 1, 3, 1, 2), c(3_600, 2, 5, 0.5, 4), c(14_400, 4, 4, 4, 4)], 14_400)).toEqual([
      { time: 0, open: 1, high: 5, low: 0.5, close: 4, volume: 2 },
      { time: 14_400, open: 4, high: 4, low: 4, close: 4, volume: 1 },
    ]);
  });

  it("measures the day from the last price before it", () => {
    const now = 200_000;
    expect(dayStats([c(now - 100_000, 1, 1, 1, 2), c(now - 5_000, 3, 3, 3, 3)], now)).toEqual({ changePct: 50, volume: 1, start: 2, high: 3, low: 3 });
    expect(dayStats([], now)).toEqual({ changePct: null, volume: 0, start: null, high: null, low: null });
  });
});

describe("open orders", () => {
  const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: NETWORKS.mainnet.usdc.issuer };
  const token = { asset_type: "credit_alphanum4", asset_code: "EURC", asset_issuer: eurc.stellar!.issuer };
  const base = { last_modified_time: "2026-12-23T10:00:00Z" };
  it("shows buys and sells in USDC per token", () => {
    const [buy, sell] = parseOffers("mainnet", [
      { ...base, id: "1", selling: usdc, buying: token, amount: "106", price_r: { n: 100, d: 106 } },
      { ...base, id: "2", selling: token, buying: usdc, amount: "10", price_r: { n: 11, d: 10 }, last_modified_time: null },
    ]);
    expect(buy).toMatchObject({ side: "buy", assetId: "EURC" });
    expect(buy!.price).toBeCloseTo(1.06);
    expect(buy!.size).toBeCloseTo(100);
    expect(sell).toMatchObject({ side: "sell", price: 1.1, size: 10 });
  });
  it("leaves out assets that are not listed", () => {
    expect(parseOffers("mainnet", [{ ...base, id: "1", selling: usdc, buying: { ...token, asset_issuer: "GFAKE" }, amount: "1", price_r: { n: 1, d: 1 } }])).toEqual([]);
  });
});

describe("limit price", () => {
  const check = (side: "buy" | "sell", price: number, totalUsdc = 100) => limitCheck({ side, price, best: side === "buy" ? 1.01 : 0.99, mid: 1, totalUsdc, asset: eurc });
  it("accepts a waiting order, warns about one that fills now, refuses a mistake", () => {
    expect(check("buy", 0.95)).toBeNull();
    expect(check("sell", 1.2)).toBeNull();
    expect(check("buy", 1.02)?.level).toBe("warn");
    expect(check("sell", 0.98)?.level).toBe("warn");
    expect(check("buy", 10)?.level).toBe("block");
    expect(check("sell", 0.1)?.level).toBe("block");
    expect(check("buy", 0.95, 30_000)?.level).toBe("block");
  });
});

describe("history", () => {
  const op = { id: "1", created_at: "2026-12-23T10:00:00Z", transaction_hash: "ab", transaction_successful: true };
  it("describes swaps and payments from the owner's side", () => {
    const swap = describeOperation("mainnet", "ME", {
      ...op, type: "path_payment_strict_send", from: "ME", to: "ME", source_amount: "10", source_asset_code: "USDC", source_asset_issuer: NETWORKS.mainnet.usdc.issuer, amount: "9.4", asset_code: "EURC", asset_issuer: eurc.stellar!.issuer,
    });
    expect(swap).toMatchObject({ title: "Swap", out: { code: "USDC", amount: 10 }, in: { code: "EURC", amount: 9.4 } });
    expect(describeOperation("mainnet", "ME", { ...op, type: "payment", from: "YOU", to: "ME", amount: "5", asset_type: "native" })).toMatchObject({ title: "Received", in: { code: "XLM", amount: 5 } });
    expect(describeOperation("mainnet", "ME", { ...op, type: "manage_buy_offer", amount: "0.0000000" }).title).toBe("Order cancelled");
  });
});

describe("trimWicks", () => {
  it("shortens only absurd wicks and keeps opens and closes", () => {
    const bar = (high: number, low: number) => ({ time: 0, open: 10, close: 11, high, low, volume: 1 });
    const rows = [bar(12, 9), bar(12, 9), bar(500, -90)];
    expect(trimWicks(rows)).toEqual([bar(12, 9), bar(12, 9), bar(15.5, 5.5)]);
    expect(trimWicks([])).toEqual([]);
  });
});

const bar = (time: number, close: number, volume = 1): Candle => ({ time, open: close, high: close, low: close, close, volume });

describe("live market", () => {
  it("lays pool quotes out as levels, each with the price of its own slice", () => {
    const b = ladder([{ size: 10, usd: 100 }, { size: 19, usd: 200 }], [{ size: 10, usd: 90 }]);
    expect(b.asks[0]).toEqual({ price: 10, size: 10, total: 100 });
    expect(b.asks[1]!.price).toBeCloseTo(100 / 9);
    expect(b.mid).toBe(9.5);
  });

  it("leaves out a slice the pool cannot fill", () => {
    expect(ladder([{ size: 10, usd: 100 }, { size: 0, usd: 200 }], []).asks).toHaveLength(1);
  });

  it("groups prices away from the middle", () => {
    const rows = [{ price: 1.0012, size: 1, total: 1 }, { price: 1.0018, size: 2, total: 3 }, { price: 1.002, size: 1, total: 4 }];
    expect(groupLevels(rows, 0.001, "ask")).toEqual([{ price: 1.002, size: 4, total: 4 }]);
    expect(groupLevels([...rows].reverse(), 0.001, "bid").map((l) => l.price.toFixed(3))).toEqual(["1.002", "1.001"]);
  });

  it("uses the middle of a tight book, and the last trade in a wide one", () => {
    const book = (bid: string, ask: string) => parseBook({ bids: [{ price: bid, amount: "1" }], asks: [{ price: ask, amount: "1" }] });
    expect(livePrice(book("0.999", "1.001"), 5)).toBe(1);
    expect(livePrice(book("0.9", "1.1"), 0.95)).toBe(0.95);
    expect(livePrice(book("0.9", "1.1"), 2)).toBe(1.1);
    expect(livePrice(undefined, 2)).toBe(2);
    expect(livePrice(undefined, undefined)).toBeNull();
  });

  it("moves the current minute and opens the next one where it closed", () => {
    const live: Candle[] = [];
    recordTick(live, 10, 61);
    recordTick(live, 12, 70);
    expect(recordTick(live, 12, 71)).toBe(false);
    recordTick(live, 11, 125);
    expect(live).toEqual([
      { time: 60, open: 10, high: 12, low: 10, close: 12, volume: 0 },
      { time: 120, open: 12, high: 12, low: 11, close: 11, volume: 0 },
    ]);
  });

  it("puts live prices on the newest bar only, and fills quiet minutes", () => {
    const out = withLive([bar(0, 1), bar(180, 2, 7)], [bar(180, 3, 0)], 60);
    expect(out.map((c) => [c.time, c.close])).toEqual([[0, 1], [60, 1], [120, 1], [180, 3]]);
    expect(out[3]).toMatchObject({ open: 2, high: 3, low: 2, volume: 7 });
    expect(withLive([bar(60, 1), bar(120, 5)], [bar(60, 9, 0), bar(120, 5, 0)], 60)[0]!.close).toBe(1);
  });

  it("keeps the newest bars when a quiet market has more than fit", () => {
    const out = withLive([bar(0, 1), bar(6_000, 2)], [], 60, 5);
    expect(out.map((c) => [c.time, c.close])).toEqual([[5_760, 1], [5_820, 1], [5_880, 1], [5_940, 1], [6_000, 2]]);
    expect(withLive([], [], 60)).toEqual([]);
  });

  it("joins bars that would float apart", () => {
    expect(connect([bar(0, 1), bar(60, 3)])[1]).toMatchObject({ open: 1, high: 3, low: 1, close: 3 });
  });

  it("averages the last closes", () => {
    expect(movingAverage([bar(0, 1), bar(60, 2), bar(120, 6)], 2)).toEqual([{ time: 60, value: 1.5 }, { time: 120, value: 4 }]);
  });
});
