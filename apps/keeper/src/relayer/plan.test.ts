import { describe, expect, it } from "vitest";
import { planRound } from "./plan.js";

const T = 1_797_942_300;
const r = (market: string, price: bigint, timestamp: number) => ({ market, price, timestamp });

describe("planRound", () => {
  it("writes every market at the newest round", () => {
    const plan = planRound({ mainnet: [r("EUR", 1n, T), r("XLM", 2n, T)], testnetLast: new Map([["EUR", T - 300]]), now: T + 200, heartbeatAfter: 600 });
    expect(plan).toEqual({
      timestamp: T,
      updates: [
        { market: "EUR", price: 1n, carried: false, sourceTimestamp: T },
        { market: "XLM", price: 2n, carried: false, sourceTimestamp: T },
      ],
    });
  });

  it("does nothing when the round was already written", () => {
    expect(planRound({ mainnet: [r("EUR", 1n, T)], testnetLast: new Map([["EUR", T]]), now: T + 100, heartbeatAfter: 600 })).toBeNull();
  });

  it("carries a lagging feed forward to the newest round", () => {
    const plan = planRound({ mainnet: [r("EUR", 1n, T - 300), r("XLM", 2n, T)], testnetLast: new Map([["EUR", T - 300], ["XLM", T - 300]]), now: T + 100, heartbeatAfter: 600 });
    expect(plan?.timestamp).toBe(T);
    expect(plan?.updates.find((u) => u.market === "EUR")).toMatchObject({ carried: true, sourceTimestamp: T - 300 });
  });

  it("writes a heartbeat round when every feed stalls", () => {
    const plan = planRound({ mainnet: [r("EUR", 1n, T)], testnetLast: new Map([["EUR", T]]), now: T + 650, heartbeatAfter: 600 });
    expect(plan).toMatchObject({ timestamp: T + 600, updates: [{ market: "EUR", carried: true }] });
  });

  it("only writes markets whose last round is older (timestamps strictly increase)", () => {
    const plan = planRound({ mainnet: [r("EUR", 1n, T), r("XAU", 3n, T)], testnetLast: new Map([["EUR", T], ["XAU", T - 300]]), now: T + 10, heartbeatAfter: 600 });
    expect(plan?.updates.map((u) => u.market)).toEqual(["XAU"]);
  });
});
