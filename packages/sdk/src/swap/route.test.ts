import { describe, expect, it } from "vitest";
import { poolOutput, sortTokens, splitRoute, toContractLegs, type PoolState } from "./route.js";

const pool = (venue: PoolState["venue"], reserveIn: bigint, reserveOut: bigint, feeBps = 30): PoolState => ({ venue, reserveIn, reserveOut, feeBps });
const A = "CAGI73MMYNECUHJPA7B4HWMVPLP2SBC3ITBNTKEHRDP5EBAF2P3GF3A2";
const B = "CDVUJL75SMNEDRIVZG2FNF3AQECS66IEISTY37TTTBR5FY2LBPM2DY6L";

describe("route splitting", () => {
  it("prices a constant-product pool with the fee rounded against the trader", () => {
    expect(poolOutput(pool("soroswap", 1_000_000n, 1_000_000n), 1_000n)).toBe(996n);
    expect(poolOutput(pool("soroswap", 1_000_000n, 1_000_000n, 0), 1_000_000n)).toBe(500_000n);
    expect(poolOutput(pool("soroswap", 0n, 5n), 10n)).toBe(0n);
  });

  it("splits a large order across equal pools and beats either alone", () => {
    const pools: [PoolState, PoolState] = [pool("soroswap", 10_000_000n, 10_000_000n), pool("aquarius", 10_000_000n, 10_000_000n)];
    const legs = splitRoute(pools, 2_000_000n);
    expect(legs.map((l) => l.amountIn)).toEqual([1_000_000n, 1_000_000n]);
    expect(legs[0]!.amountOut + legs[1]!.amountOut).toBeGreaterThan(poolOutput(pools[0], 2_000_000n));
  });

  it("uses one venue when the other is empty or much worse, and never loses input", () => {
    expect(splitRoute([pool("soroswap", 0n, 0n), pool("aquarius", 1_000_000n, 1_000_000n)], 999n).map((l) => l.venue)).toEqual(["aquarius"]);
    expect(splitRoute([pool("soroswap", 10_000_000n, 10_000_000n), pool("aquarius", 10_000_000n, 5_000_000n)], 1_000n).map((l) => l.venue)).toEqual(["soroswap"]);
    const legs = splitRoute([pool("soroswap", 7_000_003n, 9_000_001n), pool("aquarius", 3_000_001n, 4_000_003n)], 1_234_567n);
    expect(legs.reduce((s, l) => s + l.amountIn, 0n)).toBe(1_234_567n);
    expect(splitRoute([pool("soroswap", 0n, 0n), pool("aquarius", 0n, 0n)], 1_000n)).toEqual([]);
  });

  it("builds legs that end at the output token with sorted pool tokens", () => {
    expect(sortTokens(A, B)).toEqual(sortTokens(B, A));
    const legs = toContractLegs([{ venue: "soroswap", amountIn: 1n, amountOut: 1n }, { venue: "aquarius", amountIn: 2n, amountOut: 1n }], B, A, { aquariusPool: "0a".repeat(32), aquariusFeeBps: 30, soroswapPair: A });
    expect(legs[0]).toEqual({ tag: "Soroswap", values: [1n, [B, A]] });
    const hop = (legs[1] as unknown as { values: [bigint, [string[], Uint8Array, string][]] }).values[1][0]!;
    expect(hop[0]).toEqual(sortTokens(A, B));
    expect([...hop[1]]).toEqual(Array(32).fill(10));
    expect(hop[2]).toBe(A);
  });
});
