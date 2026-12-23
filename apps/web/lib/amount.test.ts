import { describe, expect, it } from "vitest";
import { afterSlippage, fromUnits, isAmountInput, normaliseAmount, portion, toUnits } from "./amount";

describe("amount text", () => {
  it("accepts what a person types and nothing else", () => {
    for (const ok of ["", "1", "0.5", ".5", "12.", "123456789012.1234567"]) expect(isAmountInput(ok), ok).toBe(true);
    for (const bad of ["-1", "1e5", "1.2.3", "0.12345678", "1234567890123", "abc"]) expect(isAmountInput(bad), bad).toBe(false);
  });

  it("cleans pasted numbers", () => {
    expect(normaliseAmount(" 1,234.50 ")).toBe("1234.50");
    expect(normaliseAmount("1,234")).toBe("1234");
    expect(normaliseAmount("0,5")).toBe("0.5");
    expect(normaliseAmount("12,75")).toBe("12.75");
  });
});

describe("base units", () => {
  it("converts without losing digits", () => {
    expect(toUnits("0.0000001")).toBe(1n);
    expect(toUnits("922337203685.4775807")).toBe(9223372036854775807n);
    expect(toUnits("12.")).toBe(120_000_000n);
    expect(toUnits(".5")).toBe(5_000_000n);
    expect(toUnits("1.00000009")).toBe(10_000_000n); // extra digits are cut, never rounded up
  });

  it("refuses text that is not an amount", () => {
    for (const bad of ["", ".", "-1", "1e3", "1,000"]) expect(toUnits(bad), bad).toBeNull();
  });

  it("round trips", () => {
    for (const s of ["0", "1", "0.0000001", "1234.56"]) expect(fromUnits(toUnits(s)!)).toBe(s);
    expect(fromUnits(-15_000_000n)).toBe("-1.5");
  });

  it("never gives a share above the balance", () => {
    expect(portion("100", 25)).toBe("25");
    expect(portion("0.0000003", 50)).toBe("0.0000001");
    expect(portion("10.1234567", 100)).toBe("10.1234567");
  });

  it("rounds the minimum down", () => {
    expect(afterSlippage(10_000n, 50)).toBe(9_950n);
    expect(afterSlippage(3n, 50)).toBe(2n);
  });
});
