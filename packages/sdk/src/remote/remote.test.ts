import { concatHex, encodeAbiParameters, encodeEventTopics, type Hex, isAddress, numberToHex, pad, parseAbiParameters } from "viem";
import { describe, expect, it } from "vitest";
import { accountAddress, ownerKey } from "./account.js";
import { routerAbi } from "./abi.js";
import { REMOTE } from "./network.js";
import { readOrder } from "./order.js";
import { circleFee, impactBps, MAX_RELAY_FEE, relayCost } from "./quote.js";
import { blocksWhen, expiresAtBlock, isHomebound, isOutbound, isRefund, readExecution } from "./track.js";

const OWNER_G = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OWNER = "0x3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5" as Hex;
const router = "0x1111111111111111111111111111111111111111";
const nonce = pad("0x07", { size: 32 });

describe("remote account", () => {
  it("matches the address computed by both contracts", () => {
    // The same vector is asserted in Rust and Solidity.
    expect(ownerKey(OWNER_G)).toBe(OWNER);
    expect(accountAddress(OWNER, router, "0x2222222222222222222222222222222222222222")).toBe("0xEAe5c217E82e34b28849A10223523569d87C3D9b");
  });

  it("refuses anything that is not a Stellar address", () => {
    for (const bad of ["", "0x1234", OWNER_G.slice(0, -1) + "A", router]) expect(() => ownerKey(bad)).toThrow("Not a Stellar address");
  });
});

describe("reading an order from a Circle message", () => {
  const token = pad("0xaa", { size: 20 });
  const pool = pad("0xbb", { size: 20 });
  const u = (v: bigint | number, size: number) => numberToHex(v, { size });
  const message = (action: number, version = 1, extra: Hex = "0x") =>
    concatHex([
      pad("0x00", { size: 148 }),
      u(1, 4), pad("0x00", { size: 64 }), u(100_000_000, 32), OWNER, u(0, 32), u(1_000, 32), u(0, 32),
      u(version, 1), u(action, 1), u(0, 1), token, pool, u(5n, 16), u(7n, 16), u(1_060, 8), u(9n, 16), extra,
    ]);

  it("returns every field, with Circle's fee taken off the money", () => {
    expect(readOrder(message(1))).toEqual({
      action: "buy", token, pool, amount: 5n, minOut: 7n, deadline: 1_060, maxRelayFee: 9n, usdc: 99_999_000n, owner: OWNER,
    });
    expect(readOrder(message(2))?.action).toBe("sell");
    expect(readOrder(message(0))?.action).toBe("return");
  });

  it("rejects what the contract would call unreadable", () => {
    expect(readOrder(message(3))).toBeNull();
    expect(readOrder(message(1, 2))).toBeNull();
    expect(readOrder(message(1, 1, "0x00"))).toBeNull();
    expect(readOrder("0x1234")).toBeNull();
  });
});

describe("fees", () => {
  it("rounds Circle's fee up", () => {
    expect(circleFee(100_000_000n)).toBe(13_000n);
    expect(circleFee(1n)).toBe(1n);
    expect(circleFee(0n)).toBe(0n);
  });

  it("charges the live network cost plus a quarter, with a signed ceiling", () => {
    // 620,000 gas at 0.01 gwei with ETH at 4,000 USDC is 0.0248 USDC, plus the fixed 0.01.
    expect(relayCost(620_000n, 10_000_000n, 4_000_000_000n)).toEqual({ expected: 43_500n, max: 130_500n });
  });

  it("never asks the user to sign more than the contracts allow", () => {
    expect(relayCost(620_000n, 10_000_000_000n, 4_000_000_000n).max).toBe(MAX_RELAY_FEE);
  });

  it("measures price impact against a small order", () => {
    expect(impactBps(1_000n, 990n, 1n, 1n)).toBe(100);
    expect(impactBps(1_000n, 1_001n, 1n, 1n)).toBe(0);
    expect(impactBps(1_000n, 0n, 1n, 0n)).toBe(0);
  });
});

const net = { ...REMOTE.testnet, base: { ...REMOTE.testnet.base, router, accountImplementation: "0x2222222222222222222222222222222222222222" } } as typeof REMOTE.testnet;
const account = "0xEAe5c217E82e34b28849A10223523569d87C3D9b";

describe("finding our transfer among others in a transaction", () => {
  const message = (o: { to?: number; caller?: Hex; sender?: Hex; amount?: bigint; expires?: bigint }) =>
    concatHex([
      pad("0x00", { size: 8 }), numberToHex(o.to ?? 27, { size: 4 }), pad("0x00", { size: 96 }), pad(o.caller ?? "0x00", { size: 32 }), pad("0x00", { size: 8 }),
      pad("0x00", { size: 68 }), numberToHex(o.amount ?? 5n, { size: 32 }), pad(o.sender ?? account, { size: 32 }), pad("0x00", { size: 64 }), numberToHex(o.expires ?? 0n, { size: 32 }),
    ]).toLowerCase() as Hex;

  it("takes only orders meant for our router", () => {
    expect(isOutbound(net)(message({ caller: router }))).toBe(true);
    expect(isOutbound(net)(message({ caller: account }))).toBe(false);
  });

  it("takes only the user's own transfer back", () => {
    const ours = isHomebound(account, 5n);
    expect(ours(message({}))).toBe(true);
    expect(ours(message({ sender: router }))).toBe(false);
    expect(ours(message({ amount: 6n }))).toBe(false);
    expect(ours(message({ to: 3 }))).toBe(false);
    expect(expiresAtBlock(message({ expires: 77n }))).toBe(77n);
  });
});

describe("reading what happened on Base", () => {
  const log = (eventName: "Bought" | "Refunded" | "SentHome", types: string, values: unknown[], n: Hex = nonce, address: Hex = router) => ({
    address, blockHash: nonce, blockNumber: 1n, logIndex: 0, transactionHash: nonce, transactionIndex: 0, removed: false,
    topics: encodeEventTopics({ abi: routerAbi, eventName, args: { owner: OWNER, nonce: n } }),
    data: encodeAbiParameters(parseAbiParameters(types), values as never),
  });
  const read = (...logs: ReturnType<typeof log>[]) => readExecution(net, { logs: logs as never, transactionHash: nonce }, nonce);

  it("reports a purchase", () => {
    const x = read(log("Bought", "address, uint256, uint256, uint256, uint256", [router, 99n, 5n, 1n, 2n]));
    expect(x).toMatchObject({ outcome: { kind: "bought", spent: 99n, received: 5n, relayFee: 1n, fee: 2n }, sentHome: 0n, account });
  });

  it("reports a refund", () => {
    const execution = read(log("Refunded", "uint256, uint256", [98n, 1n]), log("SentHome", "uint256", [98n]))!;
    expect(execution).toMatchObject({ outcome: { kind: "refunded", relayFee: 1n }, sentHome: 98n });
    expect(isRefund({ stage: "done", execution })).toBe(true);
  });

  it("is not fooled by look-alike events from another contract", () => {
    const real = log("SentHome", "uint256", [98n]);
    const fake = log("SentHome", "uint256", [0n], nonce, account);
    expect(read(real, fake)?.sentHome).toBe(98n);
    expect(read(fake)).toBeNull();
  });

  it("ignores other orders in the same transaction", () => {
    expect(read(log("SentHome", "uint256", [98n], pad("0x08", { size: 32 })))).toBeNull();
  });
});

describe("finding the block an order arrived in", () => {
  it("narrows any age down to a range one log query allows", async () => {
    const latest = 75_000_000n;
    for (const arrived of [latest, latest - 1n, latest - 199n, latest - 200n, latest - 201n, latest - 50_000n, 201n, 1n, 0n]) {
      let calls = 0;
      const range = await blocksWhen(async (b) => (calls++, b >= arrived), latest, 200n);
      expect(range!.from <= arrived && arrived <= range!.to, `${arrived}`).toBe(true);
      expect(range!.to - range!.from + 1n <= 200n).toBe(true);
      expect(range!.from >= 0n).toBe(true);
      expect(calls).toBeLessThan(35);
    }
  });

  it("finds nothing for an order that has not arrived", async () => {
    expect(await blocksWhen(async () => false, 1_000n, 200n)).toBeNull();
  });
});

describe("network settings", () => {
  it("has no mistyped address", () => {
    for (const net of Object.values(REMOTE)) {
      const all = [net.base.usdc, net.base.messageTransmitter, ...net.assets.flatMap((a) => [a.token, ...a.pools])];
      for (const a of all) expect(isAddress(a), a).toBe(true); // also verifies the checksum
      for (const c of [net.stellar.messageTransmitter, net.stellar.forwarder]) expect(ownerKey(c)).toHaveLength(66);
    }
  });

  it("keeps the unaudited mainnet route off and labels test tokens", () => {
    expect(REMOTE.mainnet.stellar.gateway).toBeNull();
    expect(REMOTE.mainnet.base.router).toBeNull();
    expect(REMOTE.testnet.assets.every((a) => a.demo && a.maxBuy <= 100)).toBe(true);
    expect(REMOTE.mainnet.assets.map((a) => a.symbol)).toEqual(["PAXG", "EURC", "ZCHF", "XSGD", "tGBP"]);
  });
});
