import { Asset } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { loopQuote, summarize } from "./scan.js";

const EURC = new Asset("EURC", "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2");

describe("loop quotes", () => {
  it("nets the network fee and joins both legs into one route", () => {
    const q = loopQuote(100, EURC, { sent: 100, received: 92.5, path: [Asset.native()] }, { sent: 92.5, received: 100.4, path: [] }, 0.001)!;
    expect(q.path).toEqual(["XLM", "EURC"]);
    expect(q.profit).toBeCloseTo(0.399, 9);
    expect(q.returnBps).toBeCloseTo(39.9, 6);
  });

  it("rejects routes longer than one path payment allows (5 intermediates)", () => {
    const hop = [Asset.native(), Asset.native(), Asset.native()];
    expect(loopQuote(10, EURC, { sent: 10, received: 9, path: hop }, { sent: 9, received: 10, path: hop }, 0)).toBeNull();
  });

  it("reports the best quote and the largest profitable size", () => {
    const mk = (size: number, profit: number) => ({ size, received: size + profit, profit, returnBps: (profit / size) * 1e4, path: [], pathAssets: [] });
    const r = summarize("EURC", [mk(10, 0.05), mk(100, 0.2), mk(1000, -3)]);
    expect(r.best?.size).toBe(100);
    expect(r.maxProfitableSize).toBe(100);
    expect(summarize("XLM", [mk(10, -1)]).maxProfitableSize).toBe(0);
  });
});
