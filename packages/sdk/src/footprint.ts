/**
 * Footprint padding for calls that create a new order or position.
 *
 * The exchange numbers orders and positions from one shared counter, and simulation fixes the new
 * entry's key (`Order(n)` / `Position(n)`) in the transaction footprint. If another order or fill
 * lands first, the counter has moved and the transaction fails with "trying to access contract data
 * key outside of the footprint". Adding the next few ids to the read-write footprint lets the
 * transaction succeed whichever of those ids it ends up with. Read-write keys that exist by the time
 * it lands (other traders' new orders) are counted as written even though they are unchanged, so
 * each padded key gets its own write and read allowance, and the instruction budget some headroom.
 * Declared write bytes are paid for whether used or not (and testnet write fees are high), so the
 * default pads only a few ids; misses beyond that are retried by `TxSender`.
 */
import { Address, nativeToScVal, scValToNative, SorobanDataBuilder, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

const ID_KEYS = new Set(["Order", "Position"]);
/** Read/write allowance per padded key: an Order or Position ledger entry is ~550 bytes. */
const BYTES_PER_KEY = 1_024;
/** Extra resource fee (stroops) per padded key, covering its write and read bytes; generous. */
const FEE_PER_KEY = 50_000;
/** Extra instructions, as a fraction of the simulated amount, and the fee for them. */
const CPU_HEADROOM = 0.15;
const FEE_PER_MILLION_INSTRUCTIONS = 1_000;

export function padIdFootprint(tx: Transaction, contractId: string, extra = 3): Transaction {
  const env = tx.toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") return tx;
  const data = new SorobanDataBuilder(env.value.tx.ext.value);
  const readWrite = data.getReadWrite();
  const contract = new Address(contractId).toString();
  const padded: xdr.LedgerKey[] = [];
  for (const key of readWrite) {
    if (key.type !== "contractData") continue;
    const cd = key.contractData;
    if (Address.fromScAddress(cd.contract).toString() !== contract) continue;
    const native = scValToNative(cd.key) as unknown;
    if (!Array.isArray(native) || native.length !== 2 || !ID_KEYS.has(native[0]) || typeof native[1] !== "bigint") continue;
    for (let i = 1n; i <= BigInt(extra); i++) {
      padded.push(idKey(cd.contract, String(native[0]), native[1] + i, cd.durability));
    }
  }
  if (padded.length === 0) return tx;
  const simulated = env.value.tx.ext.value;
  const { instructions, diskReadBytes, writeBytes } = simulated.resources;
  const extraCpu = Math.ceil(instructions * CPU_HEADROOM);
  const extraBytes = padded.length * BYTES_PER_KEY;
  const resourceFee =
    BigInt(simulated.resourceFee.toString()) + BigInt(padded.length * FEE_PER_KEY) + BigInt(Math.ceil((extraCpu / 1e6) * FEE_PER_MILLION_INSTRUCTIONS));
  const sorobanData = data
    .setReadWrite([...readWrite, ...padded])
    .setResources(instructions + extraCpu, diskReadBytes + extraBytes, writeBytes + extraBytes)
    .setResourceFee(resourceFee)
    .build();
  return TransactionBuilder.cloneFrom(tx, { sorobanData }).build();
}

function idKey(contract: xdr.ScAddress, variant: string, id: bigint, durability: xdr.ContractDataDurability): xdr.LedgerKey {
  const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant), nativeToScVal(id, { type: "u64" })]);
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability }));
}
