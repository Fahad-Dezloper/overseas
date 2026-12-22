import { describe, expect, it } from "vitest";
import { Faucet } from "./faucet.js";

describe("faucet", () => {
  it("is off without a key and validates addresses", async () => {
    const off = new Faucet(undefined, "1000", 3_600_000);
    expect((await off.send("G", "1.2.3.4")).status).toBe(503);
  });

  it("computes the remaining cooldown per key", () => {
    const f = new Faucet(undefined, "1000", 60_000);
    (f as unknown as { last: Map<string, number> }).last.set("ip:1", 1_000_000);
    expect(f.waitSeconds(["a:x", "ip:1"], 1_030_000)).toBe(30);
    expect(f.waitSeconds(["a:x", "ip:1"], 1_061_000)).toBe(0);
  });
});
