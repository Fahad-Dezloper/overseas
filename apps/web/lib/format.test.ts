import { describe, expect, it } from "vitest";
import { fmtAgo, fmtAmount, fmtEta, fmtNum, fmtPct, fmtUsd, fmtUsdCompact, NONE, shortAddr } from "./format";

describe("formatting", () => {
  it("scales decimals to the size of an amount", () => {
    expect(fmtAmount(17905.1134)).toBe("17,905.11");
    expect(fmtAmount(937.92287)).toBe("937.9229");
    expect(fmtAmount(0.2786991)).toBe("0.278699");
    expect(fmtAmount(0.0000002)).toBe("0.0000002");
    expect(fmtAmount(0)).toBe("0");
    expect(fmtAmount(NaN)).toBe(NONE);
  });

  it("does not show a small sum as zero", () => {
    expect(fmtUsd(0.004)).toBe("<$0.01");
    expect(fmtUsd(0)).toBe("$0.00");
    expect(fmtUsd(-12.5)).toBe("-$12.50");
    expect(fmtUsd(0.05998, 5)).toBe("$0.05998");
  });

  it("signs percentages, but not zero", () => {
    expect(fmtPct(1.234, 2, true)).toBe("+1.23%");
    expect(fmtPct(-0.5, 2, true)).toBe("-0.50%");
    expect(fmtPct(-0.001, 2, true)).toBe("0.00%");
  });

  it("covers the rest", () => {
    expect(fmtUsdCompact(1_250_000)).toBe("$1.25M");
    expect(fmtUsdCompact(12_345)).toBe("$12.3K");
    expect(fmtNum(Infinity)).toBe(NONE);
    expect(shortAddr("GABCDEFGHIJKLMNOP")).toBe("GABC…MNOP");
    expect(fmtAgo(1000, 1030)).toBe("just now");
    expect(fmtAgo(1000, 8300)).toBe("2 h ago");
    expect(fmtEta(20)).toBe("about 20 sec");
    expect(fmtEta(120)).toBe("about 2 min");
  });
});
