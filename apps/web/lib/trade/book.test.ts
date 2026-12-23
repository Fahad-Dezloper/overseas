import { describe, expect, it } from "vitest";
import { assetOf } from "../assets";
import { NETWORKS } from "../config";
import { dayStats, mergeCandles, parseBook, trimWicks } from "./book";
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
    expect(dayStats([c(now - 100_000, 1, 1, 1, 2), c(now - 5_000, 3, 3, 3, 3)], now)).toEqual({ changePct: 50, volume: 1 });
    expect(dayStats([], now)).toEqual({ changePct: null, volume: 0 });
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
