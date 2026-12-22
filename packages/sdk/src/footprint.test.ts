import { Account, Address, Keypair, nativeToScVal, Networks, Operation, scValToNative, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { padIdFootprint } from "./footprint.js";

const EXCHANGE = "CBXSGNC6BZUPBGCLU63BAEEBXPXQHYJ7WH4CBL34WMUU7DBIUPAC3YSD";
const key = (variant: string, id: bigint) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(EXCHANGE).toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant), nativeToScVal(id, { type: "u64" })]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

function tx(readWrite: xdr.LedgerKey[]) {
  const data = new SorobanDataBuilder().setReadWrite(readWrite).setResources(1_000_000, 0, 0).setResourceFee(100_000).build();
  return new TransactionBuilder(new Account(Keypair.random().publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET, sorobanData: data })
    .addOperation(Operation.invokeContractFunction({ contract: EXCHANGE, function: "request_open", args: [] }))
    .setTimeout(30)
    .build();
}

const rwOf = (t: ReturnType<typeof tx>) => {
  const env = t.toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("no soroban data");
  return new SorobanDataBuilder(env.value.tx.ext.value).getReadWrite();
};

describe("padIdFootprint", () => {
  it("adds the next ids after a new order key and raises the fee", () => {
    const original = tx([key("Order", 72n)]);
    const padded = padIdFootprint(original, EXCHANGE, 3);
    const ids = rwOf(padded).map((k) => (k.type === "contractData" ? scValToNative(k.contractData.key) : null));
    expect(ids).toEqual([["Order", 72n], ["Order", 73n], ["Order", 74n], ["Order", 75n]]);
    expect(Number(padded.fee)).toBe(Number(original.fee) + 3 * 50_000 + 150);
    const env = padded.toEnvelope();
    if (env.type === "envelopeTypeTx" && env.value.tx.ext.type === "sorobanData") {
      expect(env.value.tx.ext.value.resources.instructions).toBe(1_150_000);
      expect(env.value.tx.ext.value.resources.writeBytes).toBe(3 * 1_024);
    }
    expect(padded.sequence).toBe(original.sequence);
  });

  it("leaves transactions without id keys alone", () => {
    const original = tx([key("Market", 1n)]);
    expect(padIdFootprint(original, EXCHANGE)).toBe(original);
  });
});
