/**
 * Batch read of stored oracle rounds straight from ledger state: one `getLedgerEntries` call
 * returns up to 200 rounds, instead of one simulation per round. Relies on the test oracle's storage
 * layout (`Key::At(Asset::Other(symbol), timestamp)` → `PriceData`, persistent), see
 * packages/contracts/test-oracle/src/lib.rs.
 */
import { Address, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

const BATCH = 200;

function roundKey(oracle: string, market: string, ts: number): xdr.LedgerKey {
  const key = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("At"),
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(market)]),
    nativeToScVal(BigInt(ts), { type: "u64" }),
  ]);
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({ contract: new Address(oracle).toScAddress(), key, durability: xdr.ContractDataDurability.persistent }),
  );
}

export async function readRounds(server: rpc.Server, oracle: string, market: string, timestamps: number[]): Promise<{ ts: number; price: bigint }[]> {
  const out: { ts: number; price: bigint }[] = [];
  for (let i = 0; i < timestamps.length; i += BATCH) {
    const res = await server.getLedgerEntries(...timestamps.slice(i, i + BATCH).map((ts) => roundKey(oracle, market, ts)));
    for (const e of res.entries) {
      if (e.val.type !== "contractData") continue;
      const pd = scValToNative(e.val.contractData.val) as { price: bigint; timestamp: bigint };
      out.push({ ts: Number(pd.timestamp), price: pd.price });
    }
  }
  return out.sort((a, b) => a.ts - b.ts);
}
