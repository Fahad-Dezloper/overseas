import { describe, expect, it } from "vitest";
import type { RouteKind } from "../assets";
import { compareRoutes, type BestInput } from "./best";
import type { Quote, RouteOption } from "./quote";

const option = (route: RouteKind, received: number, maxUsdc?: number): RouteOption => ({ route, quote: { route, received, maxUsdc } as Quote });
const buy: BestInput = { side: "buy", amountIn: 100, open: ["stellar", "base"] };
const sell: BestInput = { ...buy, side: "sell" };

describe("best price", () => {
  it("picks whichever chain gives more after fees", () => {
    expect(compareRoutes([option("stellar", 93.6), option("base", 93.3)], buy)[0]).toMatchObject({ route: "stellar", best: true, behind: 0 });
    const large = compareRoutes([option("stellar", 46_396), option("base", 46_611)], buy);
    expect(large.map((o) => [o.route, o.best])).toEqual([["base", true], ["stellar", false]]);
    expect(large[1]!.behind).toBeCloseTo(0.461, 3);
  });

  it("keeps the home chain on a tie", () => {
    expect(compareRoutes([option("stellar", 50), option("base", 50)], buy)[0]!.route).toBe("stellar");
  });

  it("still works when one chain has no price", () => {
    const r = compareRoutes([option("stellar", 9), { route: "base", quote: null, note: "Amount is too small" }], buy);
    expect(r[0]).toMatchObject({ route: "stellar", best: true });
    expect(r[1]).toMatchObject({ best: false, note: "Amount is too small", behind: null });
    expect(compareRoutes([{ route: "stellar", quote: null }], buy).some((o) => o.best)).toBe(false);
  });

  it("sells only where the token is", () => {
    const both = [option("stellar", 106), option("base", 107)];
    expect(compareRoutes(both, { ...sell, held: { stellar: 100, base: 0 } })[0]!.route).toBe("stellar");
    expect(compareRoutes(both, { ...sell, held: { stellar: 100, base: 0 } })[1]!.note).toBe("You hold none here");
    expect(compareRoutes(both, { ...sell, held: { stellar: 100, base: 100 } })[0]!.route).toBe("base");
    // With too little on both, the best price is still shown and the balance check stops the order.
    expect(compareRoutes(both, { ...sell, held: { stellar: 1, base: 1 } })[0]).toMatchObject({ route: "base", best: true });
  });

  it("uses Base for an order above the limit on Stellar", () => {
    const r = compareRoutes([option("stellar", 47), option("base", 46, 500)], { ...buy, amountIn: 50, stellarLimit: 25 });
    expect(r[0]).toMatchObject({ route: "base", best: true });
    expect(r[1]!.note).toBe("Amount is too large");
  });

  it("never sends an order to a chain that is closed or over its limits", () => {
    expect(compareRoutes([option("stellar", 90), option("base", 99)], { ...buy, open: ["stellar"] })[0]!.route).toBe("stellar");
    expect(compareRoutes([option("stellar", 900), option("base", 990, 500)], sell)[0]!.route).toBe("stellar");
    expect(compareRoutes([option("stellar", 9), option("base", 10)], sell)[0]!.route).toBe("stellar");
    expect(compareRoutes([option("stellar", 9), option("base", 10)], { ...sell, test: true })[0]!.route).toBe("base");
  });
});
