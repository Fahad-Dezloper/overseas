import { describe, expect, it } from "vitest";
import { buildCandles } from "./candles.js";

describe("buildCandles", () => {
  it("one 5m candle per round", () => {
    const c = buildCandles([{ ts: 300, price: 10n }, { ts: 600, price: 12n }], 300);
    expect(c).toEqual([
      { t: 300, o: 10n, h: 10n, l: 10n, c: 10n, n: 1 },
      { t: 600, o: 12n, h: 12n, l: 12n, c: 12n, n: 1 },
    ]);
  });

  it("aggregates rounds into larger buckets", () => {
    const rounds = [3600, 3900, 4200, 4500, 7200].map((ts, i) => ({ ts, price: [10n, 14n, 9n, 11n, 20n][i]! }));
    expect(buildCandles(rounds, 3600)).toEqual([
      { t: 3600, o: 10n, h: 14n, l: 9n, c: 11n, n: 4 },
      { t: 7200, o: 20n, h: 20n, l: 20n, c: 20n, n: 1 },
    ]);
  });
});
