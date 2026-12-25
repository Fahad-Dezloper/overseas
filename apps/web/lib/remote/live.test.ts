import { type OrderStatus, REMOTE } from "@overseas/sdk";
import { describe, expect, it } from "vitest";
import type { StoredOrder } from "./history";
import { readEvent } from "./discover";
import { api, listed, view } from "./live";

const T0 = 1_000_000;
const net = { ...REMOTE.mainnet };
const order = (side: "buy" | "sell" = "buy"): StoredOrder => ({ id: "ab", owner: "G", network: "mainnet", assetId: "PAXG", side, amountIn: "10", expected: "1", createdAt: T0 });
const outbound = { message: "0x", attestation: "0x", nonce: "0x" } as const;
type Outcome = NonNullable<OrderStatus["execution"]>["outcome"];
const ran = (outcome: Outcome, stage: OrderStatus["stage"], sentHome = 0n): OrderStatus => ({ stage, outbound, execution: { hash: "0xcd", account: "0x01", outcome, sentHome } });
const refunded: Outcome = { kind: "refunded", relayFee: 1n };

describe("what the user sees for a Base order", () => {
  it("moves through the stages of a buy", () => {
    expect(Object.keys(view(net, order(), { stage: "confirming" }, T0 + 5).reached)).toEqual(["signed"]);
    expect(Object.keys(view(net, order(), { stage: "delivering", outbound }, T0 + 9).reached)).toEqual(["signed", "bridged"]);
    const done = view(net, order(), ran({ kind: "bought", received: 5n * 10n ** 17n, spent: 1n, relayFee: 0n, fee: 0n }, "done"), T0 + 20);
    expect(done).toMatchObject({ state: "done", received: "0.5" });
    expect(done.reached.done?.href).toBe("https://basescan.org/tx/0xcd");
  });

  it("does not call a sale done until the money is on Stellar", () => {
    const sold: Outcome = { kind: "sold", sold: 1n, received: 9_000_000n, relayFee: 0n, fee: 0n };
    expect(view(net, order("sell"), ran(sold, "returning", 9_000_000n), T0 + 20).state).toBe("active");
    expect(view(net, order("sell"), ran(sold, "done", 9_000_000n), T0 + 40)).toMatchObject({ state: "done", received: "9" });
  });

  it("explains a refund, and only calls it refunded once it arrived", () => {
    expect(view(net, order(), ran(refunded, "returning", 9_900_000n), T0 + 20)).toMatchObject({ state: "refunding", refund: { amount: "9.9" } });
    const back = view(net, order(), ran(refunded, "done", 9_900_000n), T0 + 40);
    expect(back.state).toBe("refunded");
    expect(back.message).toContain("price stayed past your minimum");
  });

  it("says the asset is still held when a sale expires", () => {
    expect(view(net, order("sell"), { stage: "done", outbound, expired: true }, T0 + 700)).toMatchObject({ state: "failed", message: expect.stringContaining("still hold") });
  });

  it("admits when an order is slow", () => {
    expect(view(net, order(), { stage: "delivering", outbound }, T0 + 200).state).toBe("delayed");
  });

  it("does not guess that an old order is delayed before checking it", () => {
    const old = view(net, order(), { stage: "delivering", outbound }, T0 + 200);
    expect(listed(net, order(), false, T0 + 7_200).state).toBe("checking");
    expect(listed(net, { ...order(), last: old }, false, T0 + 7_200)).toMatchObject({ state: "checking", message: undefined });
    expect(listed(net, { ...order(), last: old }, true, T0 + 7_200).state).toBe("delayed");
    expect(listed(net, order(), false, T0 + 10).state).toBe("active");
    expect(listed(net, { ...order(), last: { ...old, state: "done" } }, false, T0 + 7_200).state).toBe("done");
  });

  it("recognises an order placed on another device", () => {
    const token = new Uint8Array(Buffer.from(net.assets[0]!.token.slice(2), "hex"));
    const e = { action: 1, token, usdc: 100_000_000n, amount: 0n, min_out: 2n * 10n ** 15n };
    expect(readEvent(net, "G", "ab", T0, e)).toEqual({ id: "ab", owner: "G", network: "mainnet", assetId: "PAXG", side: "buy", amountIn: "10", expected: "0.002", createdAt: T0 });
    expect(readEvent(net, "G", "ab", T0, { ...e, action: 0 })).toBeNull();
    expect(readEvent(net, "G", "ab", T0, { ...e, token: new Uint8Array(20) })).toBeNull();
  });

  it("keeps the mainnet route closed", async () => {
    expect(api.availability("mainnet").ready).toBe(false);
    await expect(api.buildOrder({ network: "mainnet" } as never, "G")).rejects.toThrow();
  });
});
