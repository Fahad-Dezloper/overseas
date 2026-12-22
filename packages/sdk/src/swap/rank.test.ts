import { describe, expect, it } from "vitest";
import { INSTRUMENTS, SWAP_USDC } from "./instruments.js";
import { fromUnits, rankQuotes, toUnits, type RawQuote } from "./rank.js";

const quote = (over: Partial<RawQuote>): RawQuote => ({
  venue: "lifi", via: [], token: { symbol: "XAUT", chain: "ethereum" }, amountOut: "1", minOut: "0.99", gasUsd: 0, etaSeconds: 30, signatures: 1, needsEvmWallet: false, ...over,
});

describe("units", () => {
  it("round-trips decimals without floating point", () => {
    expect(toUnits("1000.5", 7)).toBe(10_005_000_000n);
    expect(toUnits("0.123456789012345678", 18)).toBe(123456789012345678n);
    expect(fromUnits("2788115", 6)).toBe("2.788115");
    expect(fromUnits("5", 7)).toBe("0.0000005");
    expect(fromUnits("30000000", 7)).toBe("3");
  });

  it("refuses signs, exponents, junk and lost precision", () => {
    for (const bad of ["-1", "1e3", "", "abc", "1.", ".5", " 1"]) expect(() => toUnits(bad, 7)).toThrow();
    expect(() => toUnits("0.00000001", 7)).toThrow(/decimals/);
    expect(toUnits("1.10000000", 7)).toBe(11_000_000n);
  });
});

describe("ranking", () => {
  it("prefers more received after gas, not the biggest headline amount", () => {
    const r = rankQuotes([quote({ amountOut: "1.001", gasUsd: 40, venue: "lifi" }), quote({ amountOut: "1.000", venue: "near-intents" })], "buy", 3580, 3580);
    expect(r.map((q) => q.venue)).toEqual(["near-intents", "lifi"]);
    expect(r[0]!.costBps).toBeCloseTo(0, 6);
  });

  it("blocks prices far from the oracle in both directions and ranks them last", () => {
    const r = rankQuotes([quote({ amountOut: "7", venue: "lifi" }), quote({ amountOut: "0.5" }), quote({ amountOut: "0.99", venue: "near-intents" })], "buy", 3580, 3580);
    expect(r[0]).toMatchObject({ venue: "near-intents", blocked: null });
    expect(r.slice(1).every((q) => q.blocked)).toBe(true);
  });

  it("prices sells in USDC", () => {
    const [q] = rankQuotes([quote({ amountOut: "3560", gasUsd: 2 })], "sell", 1, 3580);
    expect(q!.netOut).toBe(3558);
    expect(q!.costBps).toBeCloseTo((22 / 3580) * 1e4, 6);
  });

  it("ranks without a reference, and blocks trades smaller than their fees", () => {
    const [q] = rankQuotes([quote({ amountOut: "100", gasUsd: 1 })], "buy", 200, null);
    expect(q).toMatchObject({ netOut: 99.5, costBps: null, blocked: null });
    expect(rankQuotes([quote({ amountOut: "1", gasUsd: 5 })], "sell", 1, 1)[0]!.blocked).toMatch(/Fees/);
  });
});

describe("instruments", () => {
  it("has unique ids and a route for every token", () => {
    expect(new Set(INSTRUMENTS.map((i) => i.id)).size).toBe(INSTRUMENTS.length);
    for (const t of INSTRUMENTS.flatMap((i) => i.tokens)) expect(!!(t.stellar || t.near || t.lifi), t.symbol).toBe(true);
    expect(SWAP_USDC.stellar && SWAP_USDC.near && SWAP_USDC.lifi).toBeTruthy();
  });
});
