import { SCALE, toUnits } from "../amount";
import { limitSize } from "./limit";
import { describe, expect, it } from "vitest";
import { assetOf } from "../assets";
import { choosePair, impactPct, orderProblem, stellarFee, walletProblem } from "./rules";

const eurc = assetOf("mainnet", "EURC")!;
const gold = assetOf("mainnet", "PAXG")!;
const order = (o: Partial<Parameters<typeof orderProblem>[0]>) => orderProblem({ asset: eurc, side: "buy", amountIn: 100, usd: 100, impact: 0.1, ...o });

describe("fees", () => {
  it("is free up to 1,000 USDC and 0.10% above", () => {
    expect(stellarFee(1_000)).toBe(0);
    expect(stellarFee(5_000)).toBe(4);
    expect(stellarFee(1_000.5)).toBeCloseTo(0.0005, 9);
  });
});

describe("limits", () => {
  it("allows an order at the limit and refuses one above it", () => {
    expect(order({ amountIn: 25_000, usd: 25_000 })).toBeNull();
    expect(order({ amountIn: 25_010, usd: 25_010 })?.level).toBe("block");
  });

  it("has a smallest order on Base only", () => {
    expect(order({ asset: gold, amountIn: 19, usd: 19 })?.level).toBe("block");
    expect(order({ asset: gold, amountIn: 20, usd: 20 })).toBeNull();
    expect(order({ amountIn: 1, usd: 1 })).toBeNull();
  });

  it("warns about a poor price and refuses a very poor one", () => {
    expect(order({ impact: 0.5 })).toBeNull();
    expect(order({ impact: 0.8 })?.level).toBe("warn");
    expect(order({ impact: 3.1 })?.level).toBe("block");
    expect(order({ impact: -1 })).toBeNull();
    // A pool can agree with itself and still be wrong.
    expect(order({ offReference: 1.4 })).toBeNull();
    expect(order({ offReference: -8 })).toBeNull();
    expect(order({ offReference: 2 })?.level).toBe("warn");
    expect(order({ offReference: 6 })?.level).toBe("block");
  });

  it("follows the room the quote reports, and lets test orders be small", () => {
    expect(order({ asset: gold, amountIn: 500, usd: 500, maxUsdc: 400 })?.text).toContain("400 USDC");
    expect(order({ asset: gold, amountIn: 400, usd: 400, maxUsdc: 400 })).toBeNull();
    expect(order({ asset: { ...gold, test: true }, amountIn: 3, usd: 3 })).toBeNull();
  });

  it("says nothing about an empty field", () => {
    expect(order({ amountIn: NaN, usd: null })).toBeNull();
  });

  it("measures the cost in both directions", () => {
    expect(impactPct("buy", 100, 99, 1)).toBeCloseTo(1);
    expect(impactPct("sell", 100, 198, 2)).toBeCloseTo(1);
    expect(impactPct("buy", 100, 10, 0)).toBeNull();
  });
});

describe("wallet checks", () => {
  const w = { exists: true, available: 100, spendableXlm: 5, canReceive: true };
  it("finds the first thing that stops an order", () => {
    expect(walletProblem(w, 100)).toBeNull();
    expect(walletProblem({ ...w, exists: false }, 1)).toBe("unfunded");
    expect(walletProblem(w, 100.01)).toBe("balance");
    expect(walletProblem({ ...w, spendableXlm: 0.3, canReceive: false }, 1)).toBe("no-xlm");
    expect(walletProblem({ ...w, spendableXlm: 0.3 }, 1)).toBeNull();
  });
});

describe("choosing the pair", () => {
  const buyEuro = { side: "buy" as const, assetId: "EURC" };
  it("always keeps USDC on one side", () => {
    expect(choosePair(buyEuro, "receive", "PAXG")).toEqual({ side: "buy", assetId: "PAXG" });
    expect(choosePair(buyEuro, "pay", "PAXG")).toEqual({ side: "sell", assetId: "PAXG" });
    expect(choosePair(buyEuro, "receive", "USDC")).toEqual({ side: "sell", assetId: "EURC" });
    expect(choosePair(buyEuro, "pay", "USDC")).toEqual(buyEuro);
  });
});

describe("limitSize", () => {
  const u = (v: string) => toUnits(v)!;
  it("sells exactly what was typed", () => {
    expect(limitSize("sell", u("12.5"), u("1.07"))).toBe(u("12.5"));
  });
  it("turns dollars into an amount to buy", () => {
    expect(limitSize("buy", u("107"), u("1.07"))).toBe(u("100"));
  });
  it("never costs more than the amount typed", () => {
    for (const [pay, price] of [["100", "3"], ["0.0000001", "3558.85"], ["99999.9999999", "1.0664999"], ["1", "0.0600001"]] as const) {
      const cost = (limitSize("buy", u(pay), u(price)) * u(price)) / SCALE;
      expect(cost <= u(pay)).toBe(true);
    }
  });
  it("is nothing without a price", () => {
    expect(limitSize("buy", u("100"), 0n)).toBe(0n);
  });
});
