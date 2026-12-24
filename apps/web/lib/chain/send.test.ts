import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { sendSigned, type SendServer } from "./send";
import { answered } from "./wallet";

const key = Keypair.random();
const tx = new TransactionBuilder(new Account(key.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.bumpSequence({ bumpTo: "5" }))
  .setTimeout(60)
  .build();
const offline = new TypeError("Failed to fetch");

/** Each list is played back in order; its last entry repeats. An Error is thrown. */
function server(sends: unknown[], gets: unknown[] = ["NOT_FOUND"]) {
  const play = (list: unknown[]) => vi.fn(async () => {
    const next = list.length > 1 ? list.shift() : list[0];
    if (next instanceof Error) throw next;
    return { status: next };
  });
  return { sendTransaction: play([...sends]), getTransaction: play([...gets]) } as unknown as SendServer & { sendTransaction: ReturnType<typeof vi.fn>; getTransaction: ReturnType<typeof vi.fn> };
}
const send = (s: SendServer) => sendSigned(s, tx, { seconds: 5, wait: async () => {} });

describe("sending a signed transaction", () => {
  it("reports what the ledger says", async () => {
    expect(await send(server(["PENDING"], ["NOT_FOUND", "SUCCESS"]))).toEqual({ state: "success" });
    expect(await send(server(["PENDING"], ["FAILED"]))).toEqual({ state: "failed" });
  });

  it("finds an order that arrived although the connection dropped", async () => {
    expect(await send(server([offline, "DUPLICATE"], ["SUCCESS"]))).toEqual({ state: "success" });
    // The first copy was used, so Stellar refuses the second one.
    expect(await send(server([offline, "ERROR"], ["SUCCESS"]))).toEqual({ state: "success" });
  });

  it("never calls an uncertain order failed", async () => {
    expect(await send(server([offline], [offline]))).toEqual({ state: "unknown" });
    expect(await send(server([offline, "ERROR"]))).toEqual({ state: "unknown" });
    expect(await send(server(["PENDING"]))).toEqual({ state: "unknown" });
  });

  it("keeps looking when the connection drops while waiting", async () => {
    expect(await send(server(["PENDING"], [offline, offline, "SUCCESS"]))).toEqual({ state: "success" });
  });

  it("says that nothing was sent only when that is certain", async () => {
    const refused = server(["ERROR"]);
    expect(await send(refused)).toMatchObject({ state: "refused", reason: expect.stringContaining("No money moved") });
    expect(refused.getTransaction).not.toHaveBeenCalled();
    const busy = server(["TRY_AGAIN_LATER"]);
    expect(await send(busy)).toMatchObject({ state: "refused", reason: expect.stringContaining("Nothing was sent") });
    expect(busy.sendTransaction).toHaveBeenCalledTimes(4);
    expect(await send(server(["TRY_AGAIN_LATER", "PENDING"], ["SUCCESS"]))).toEqual({ state: "success" });
  });
});

describe("waiting for the wallet", () => {
  it("gives up on a wallet that never answers", async () => {
    await expect(answered(new Promise(() => {}), 5)).rejects.toThrow("did not answer");
  });
  it("passes on an answer or a refusal", async () => {
    expect(await answered(Promise.resolve("signed"), 1_000)).toBe("signed");
    await expect(answered(Promise.reject(new Error("declined")), 1_000)).rejects.toThrow("declined");
  });
});
