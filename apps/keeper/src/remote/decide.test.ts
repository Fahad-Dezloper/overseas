import { describe, expect, it } from "vitest";
import { buyInput, decide, type Facts } from "./decide.js";

const facts = (order: Partial<Facts["order"]>, rest: Partial<Facts> = {}): Facts => ({
  order: { action: "sell", token: "0x", pool: "0x", amount: 10n, minOut: 100n, deadline: 1_000, maxRelayFee: 50n, usdc: 1n, owner: "0x", ...order },
  now: 900, quote: 100n, balance: 10n, cost: 20n, subsidise: false, ...rest,
});
const buy = { action: "buy", usdc: 1_000n } as const;

describe("delivering orders", () => {
  it("charges the cost, never more than the user signed or the contract allows", () => {
    expect(decide(facts({}))).toEqual({ do: "deliver", relayFee: 20n });
    expect(decide(facts({ maxRelayFee: 5n }, { subsidise: true }))).toEqual({ do: "deliver", relayFee: 5n });
    expect(decide(facts({ ...buy, usdc: 10n ** 9n, maxRelayFee: 10n ** 9n }, { cost: 3_000_000n, subsidise: true }))).toEqual({ do: "deliver", relayFee: 2_000_000n });
  });

  it("waits for cheaper gas instead of giving up on an order that carries money", () => {
    expect(decide(facts({ ...buy, maxRelayFee: 19n })).do).toBe("wait");
    expect(decide(facts({ action: "return", maxRelayFee: 19n }, { balance: 1_000n })).do).toBe("wait");
  });

  it("is not tricked into paying for an order that is worth nothing", () => {
    expect(decide(facts({ ...buy, usdc: 1n, maxRelayFee: 10n ** 12n }, { now: 2_000 })).do).toBe("wait");
    expect(decide(facts({ minOut: 1n, maxRelayFee: 10n ** 12n }, { quote: 30n })).do).toBe("wait");
  });

  it("holds a purchase until it can fill, then refunds it after the deadline", () => {
    expect(decide(facts(buy)).do).toBe("deliver");
    expect(decide(facts(buy, { quote: 99n })).do).toBe("wait");
    expect(decide(facts({ ...buy, minOut: 0n }, { quote: 0n })).do).toBe("wait");
    expect(decide(facts(buy, { quote: 0n, now: 1_005 })).do).toBe("wait"); // Base's clock may be behind ours
    expect(decide(facts(buy, { quote: 0n, now: 1_011 })).do).toBe("deliver");
  });

  it("holds a sell until it can fill, and drops it once expired", () => {
    expect(decide(facts({}, { quote: 99n })).do).toBe("wait");
    expect(decide(facts({}, { balance: 9n })).do).toBe("wait");
    expect(decide(facts({}, { now: 1_011 })).do).toBe("drop");
  });

  it("prices a purchase on what is left after fees", () => {
    expect(buyInput(facts({ ...buy, usdc: 1_000_000n }).order, 20n)).toBe(999_980n - 1_999n);
  });
});
