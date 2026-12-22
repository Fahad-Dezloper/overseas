import { describe, expect, it } from "vitest";
import { closeAcceptable, planOpen, PROFILES, side } from "./strategy.js";

const fixed = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};
const P = 100_000_000_000_000n; // 1.0

describe("bot strategy", () => {
  it("momentum follows and contrarian fades the last moves", () => {
    const up = [P, P + 10n, P + 20n, P + 30n];
    expect(side("momentum", up, fixed(0.9))).toBe(true);
    expect(side("contrarian", up, fixed(0.1))).toBe(false);
    expect(side("momentum", [P], fixed(0.1))).toBe(true); // no history: coin flip
  });

  it("plans orders inside the profile and under the market's max leverage", () => {
    const bot4 = PROFILES.find((p) => p.identity === "orbitfx-bot-4")!;
    const plan = planOpen(bot4, 10, P, [P, P + 1n], fixed(0.9999));
    expect(plan.isLong).toBe(true);
    expect(plan.collateral).toBe(300n * 10_000_000n);
    expect(plan.size / plan.collateral).toBe(9n);
    expect(plan.acceptablePrice).toBe((P * 10_200n) / 10_000n);
    expect(plan.tp).toBe((P * 10_025n) / 10_000n);
    expect(plan.sl).toBe(0n);
  });

  it("puts stop-losses on the losing side for shorts", () => {
    const bot2 = PROFILES.find((p) => p.identity === "orbitfx-bot-2")!;
    const plan = planOpen(bot2, 25, P, [P + 50n, P], fixed(0));
    expect(plan.isLong).toBe(true); // contrarian buys the dip
    const short = planOpen(bot2, 25, P, [P, P + 50n], fixed(0));
    expect(short.isLong).toBe(false);
    expect(short.sl).toBeGreaterThan(P);
    expect(short.tp).toBeLessThan(P);
    expect(closeAcceptable(false, P)).toBe((P * 102n) / 100n);
  });
});
