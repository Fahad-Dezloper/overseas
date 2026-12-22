import type { RawQuote } from "@orbitfx/sdk";
import { describe, expect, it, vi } from "vitest";
import { NoQuote } from "./http.js";
import { SwapService, type Quoter } from "./service.js";

const ok = (venue: RawQuote["venue"], amountOut: string): Quoter =>
  vi.fn(async () => ({ venue, via: [], amountOut, minOut: amountOut, gasUsd: 0, etaSeconds: 30, signatures: 1, needsEvmWallet: false }));
const fail = (e: Error): Quoter => vi.fn(async () => Promise.reject(e));
const gold = async () => ({ usd: 3580, timestamp: 1 });

describe("swap service", () => {
  it("asks each venue that has the token and ranks the answers", async () => {
    const q = { "stellar-dex": ok("stellar-dex", "9"), "near-intents": ok("near-intents", "0.999"), lifi: ok("lifi", "1.0") };
    const r = await new SwapService(q, gold).quote("XAU", "buy", "3580");
    expect(r.routes.map((x) => x.venue)).toEqual(["lifi", "near-intents"]);
    expect(q["stellar-dex"]).not.toHaveBeenCalled();
    expect(r.execution).toBe("quote-only");
  });

  it("keeps working when venues fail, without leaking internal errors", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await new SwapService({ "stellar-dex": ok("stellar-dex", "1"), "near-intents": fail(new Error("secret upstream detail")), lifi: fail(new NoQuote("No route at this size")) }, gold).quote("XAU", "buy", "3580");
    expect(r.routes).toEqual([]);
    expect(r.unavailable.map((u) => u.reason).sort()).toEqual(["Did not respond", "No route at this size"]);
  });

  it("says so when the oracle cannot be read", async () => {
    const r = await new SwapService({ "stellar-dex": ok("stellar-dex", "1"), "near-intents": ok("near-intents", "1"), lifi: ok("lifi", "1") }, async () => Promise.reject(new Error("rpc"))).quote("XAU", "buy", "3580");
    expect(r).toMatchObject({ reference: null, referenceOk: false });
    expect(r.routes[0]!.costBps).toBeNull();
  });

  it("shares one upstream call for equal amounts, then refreshes", async () => {
    let t = 0;
    const lifi = ok("lifi", "1");
    const s = new SwapService({ "stellar-dex": ok("stellar-dex", "1"), "near-intents": ok("near-intents", "1"), lifi }, gold, () => t);
    await Promise.all([s.quote("XAU", "buy", "100"), s.quote("XAU", "buy", "100.0")]);
    expect(lifi).toHaveBeenCalledTimes(1);
    t = 31_000;
    await s.quote("XAU", "buy", "100");
    expect(lifi).toHaveBeenCalledTimes(2);
  });

  it("rejects bad input before calling anyone", () => {
    const lifi = ok("lifi", "1");
    const s = new SwapService({ "stellar-dex": lifi, "near-intents": lifi, lifi }, gold);
    for (const [i, side, a] of [["NOPE", "buy", "1"], ["XAU", "hold", "1"], ["XAU", "buy", "0"], ["XAU", "buy", "-5"], ["XAU", "sell", "0.0000001"]] as const) expect(() => s.quote(i, side, a)).toThrow();
    expect(lifi).not.toHaveBeenCalled();
  });
});
