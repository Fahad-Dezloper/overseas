/**
 * Follows an order across both chains from its Stellar transaction hash alone. Everything is read from
 * Circle and the chains, so an order can be found again after a crash, a refresh or on another device.
 */
import { Account, BASE_FEE, Contract, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { type Address, type Hash, type Hex, hexToBytes, hexToNumber, isAddressEqual, pad, parseEventLogs, type PublicClient, size, slice, type TransactionReceipt } from "viem";
import { remoteAccount } from "./account.js";
import { routerAbi, transmitterAbi } from "./abi.js";
import { baseClient } from "./client.js";
import type { RemoteNetwork } from "./network.js";
import { readOrder } from "./order.js";

const STELLAR_DOMAIN = 27;
const BASE_DOMAIN = 6;

export interface Attested {
  message: Hex;
  attestation: Hex;
  nonce: Hex;
}

/** What the router did with an order, read from its events. */
export interface Execution {
  hash: Hash;
  /** The user's account on Base. */
  account: Address;
  outcome:
    | { kind: "bought"; received: bigint; spent: bigint; relayFee: bigint; fee: bigint }
    | { kind: "sold"; sold: bigint; received: bigint; relayFee: bigint; fee: bigint }
    /** The purchase did not fill before its deadline. */
    | { kind: "refunded"; relayFee: bigint }
    | { kind: "returned"; relayFee: bigint }
    | { kind: "unreadable" };
  /** USDC now travelling back to Stellar, 6 decimals. */
  sentHome: bigint;
}

/**
 * confirming: the Stellar payment is waiting for Circle.
 * delivering: Circle confirmed it. It is on its way to Base, or waiting there for its price.
 * returning: the trade is settled and USDC is travelling back to Stellar.
 * done: nothing left to happen; see `execution` for the result.
 */
export interface OrderStatus {
  stage: "confirming" | "delivering" | "returning" | "done";
  /** Circle's message on Base. Present once confirmed. */
  outbound?: Attested;
  execution?: Execution;
  /** The order was a sale whose price was never reached in time. Nothing was sold. */
  expired?: boolean;
  /** The transfer back to Stellar. Present once Circle confirmed it. */
  homebound?: Attested;
}

/** The purchase failed and its money went back to Stellar. */
export const isRefund = (s: OrderStatus) => s.execution?.outcome.kind === "refunded";

/**
 * Circle's attested message in a transaction, or null while it is still being confirmed. One transaction can
 * carry several transfers, some from strangers, so the caller says which one it means.
 */
async function fetchAttested(net: RemoteNetwork, sourceDomain: number, txHash: string, wanted: (message: Hex) => boolean): Promise<Attested | null> {
  const res = await fetch(`${net.attestations}/v2/messages/${sourceDomain}?transactionHash=${txHash}`, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return null; // not indexed yet
  if (!res.ok) throw new Error(`Circle's confirmation service answered ${res.status}`);
  const body = (await res.json()) as { messages?: { message?: string; attestation?: string; status?: string }[] };
  for (const m of body.messages ?? []) {
    if (m.status !== "complete" || !m.message?.startsWith("0x") || !m.attestation?.startsWith("0x")) continue;
    const message = m.message as Hex;
    if (size(message) >= HOOK && wanted(message)) return { message, attestation: m.attestation as Hex, nonce: slice(message, 12, 44) };
  }
  return null;
}

// Where Circle puts things in a message: a 148-byte header, then the transfer.
const BODY = 148;
const HOOK = BODY + 228;

/** Only our router can deliver an order, so that is what marks one. */
export const isOutbound = (net: RemoteNetwork) => (message: Hex) =>
  net.base.router !== null && slice(message, 108, 140) === pad(net.base.router, { size: 32 }).toLowerCase();

/** The transfer back is the one our user's account sent, for the amount the router reported. */
export const isHomebound = (account: Address, amount: bigint) => (message: Hex) =>
  hexToNumber(slice(message, 8, 12)) === STELLAR_DOMAIN &&
  slice(message, BODY + 100, BODY + 132) === pad(account, { size: 32 }).toLowerCase() &&
  BigInt(slice(message, BODY + 68, BODY + 100)) === amount;

/** Last block (or ledger) of the destination chain at which Circle's signature is valid. 0 means forever. */
export const expiresAtBlock = (message: Hex) => BigInt(slice(message, BODY + 196, BODY + 228));

/** Ask Circle to sign an expired message again. The new signature then appears under the same transaction. */
export async function requestReattestation(net: RemoteNetwork, nonce: Hex): Promise<void> {
  const res = await fetch(`${net.attestations}/v2/reattest/${nonce}`, { method: "POST", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Circle would not sign the transfer again (${res.status})`);
}

export const fetchOutbound = (net: RemoteNetwork, stellarTx: string) => fetchAttested(net, STELLAR_DOMAIN, stellarTx, isOutbound(net));
export const fetchHomebound = (net: RemoteNetwork, x: Execution) => fetchAttested(net, BASE_DOMAIN, x.hash, isHomebound(x.account, x.sentHome));

export async function isDelivered(net: RemoteNetwork, nonce: Hex, client: PublicClient = baseClient(net)): Promise<boolean> {
  return (await client.readContract({ address: net.base.messageTransmitter, abi: transmitterAbi, functionName: "usedNonces", args: [nonce] })) !== 0n;
}

/** Whether the transfer back has been paid out on Stellar. */
export async function isHome(net: RemoteNetwork, nonce: Hex): Promise<boolean> {
  const server = new rpc.Server(net.stellar.rpcUrl);
  // A read-only simulation never uses the source account, so any valid address works.
  const source = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const call = new Contract(net.stellar.messageTransmitter).call("is_nonce_used", xdr.ScVal.scvBytes(hexToBytes(nonce)));
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: net.stellar.passphrase }).addOperation(call).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error("Could not read Stellar");
  return scValToNative(sim.result.retval) === true;
}

export function readExecution(net: RemoteNetwork, receipt: Pick<TransactionReceipt, "logs" | "transactionHash">, nonce: Hex): Execution | null {
  const { router } = net.base;
  if (!router) return null;
  // Other contracts in the same transaction can emit look-alike events.
  const logs = receipt.logs.filter((l) => isAddressEqual(l.address, router));
  let x: Execution | null = null;
  for (const e of parseEventLogs({ abi: routerAbi, logs })) {
    if (!("nonce" in e.args) || e.args.nonce !== nonce) continue;
    x ??= { hash: receipt.transactionHash, account: remoteAccount(net, e.args.owner)!, outcome: { kind: "unreadable" }, sentHome: 0n };
    if (e.eventName === "Bought") x.outcome = { kind: "bought", received: e.args.received, spent: e.args.spent, relayFee: e.args.relayFee, fee: e.args.fee };
    if (e.eventName === "Sold") x.outcome = { kind: "sold", sold: e.args.sold, received: e.args.received, relayFee: e.args.relayFee, fee: e.args.fee };
    if (e.eventName === "Refunded") x.outcome = { kind: "refunded", relayFee: e.args.relayFee };
    if (e.eventName === "Returned") x.outcome = { kind: "returned", relayFee: e.args.relayFee };
    if (e.eventName === "SentHome") x.sentHome = e.args.amount;
  }
  return x;
}

/** Public Base nodes answer log queries over 200 blocks at most, which is 40 seconds. */
const LOG_WINDOW = 200n;

/**
 * Narrows down when something that stays true became true: the result is at most `width` blocks ending at a
 * block where it holds, and holding it did not start before them. Null if it never held up to `latest`.
 */
export async function blocksWhen(holds: (block: bigint) => Promise<boolean>, latest: bigint, width: bigint): Promise<{ from: bigint; to: bigint } | null> {
  if (!(await holds(latest))) return null;
  let to = latest;
  let before = -1n;
  // Step back in growing jumps first, because most orders are recent.
  for (let jump = width; to - jump >= 0n; jump *= 8n) {
    if (!(await holds(to - jump))) {
      before = to - jump;
      break;
    }
    to -= jump;
  }
  while (to - before > width) {
    const middle = (to + before) / 2n;
    if (await holds(middle)) to = middle;
    else before = middle;
  }
  return { from: before + 1n, to };
}

/** Circle's contract on Base remembers every delivered message, so its past state shows when ours arrived. */
async function findExecution(net: RemoteNetwork, nonce: Hex, client: PublicClient): Promise<Execution | null> {
  if (!net.base.router) return null;
  const deliveredBy = async (blockNumber: bigint) =>
    (await client.readContract({ address: net.base.messageTransmitter, abi: transmitterAbi, functionName: "usedNonces", args: [nonce], blockNumber })) !== 0n;
  const range = await blocksWhen(deliveredBy, await client.getBlockNumber(), LOG_WINDOW);
  if (!range) return null;
  const events = routerAbi.filter((x) => x.type === "event");
  const logs = await client.getLogs({ address: net.base.router, events, fromBlock: range.from, toBlock: range.to });
  const hit = logs.find((l) => "nonce" in l.args && l.args.nonce === nonce);
  return hit ? readExecution(net, await client.getTransactionReceipt({ hash: hit.transactionHash }), nonce) : null;
}

/** Pass the previous status to skip steps that are already known. */
export async function trackOrder(net: RemoteNetwork, stellarTx: string, known: Partial<OrderStatus> = {}, client: PublicClient = baseClient(net)): Promise<OrderStatus> {
  const outbound = known.outbound ?? (await fetchOutbound(net, stellarTx));
  if (!outbound) return { stage: "confirming" };
  let execution = known.execution;
  if (!execution) {
    if (!(await isDelivered(net, outbound.nonce, client))) {
      const order = readOrder(outbound.message);
      // Relayers hold back a sale that cannot fill, and after the deadline it is void.
      const expired = order?.action === "sell" && Date.now() / 1000 > order.deadline;
      return expired ? { stage: "done", outbound, expired } : { stage: "delivering", outbound };
    }
    execution = (await findExecution(net, outbound.nonce, client)) ?? undefined;
    if (!execution) return { stage: "delivering", outbound };
  }
  if (execution.sentHome === 0n) return { stage: "done", outbound, execution };
  const homebound = known.homebound ?? (await fetchHomebound(net, execution)) ?? undefined;
  if (!homebound) return { stage: "returning", outbound, execution };
  return { stage: (await isHome(net, homebound.nonce)) ? "done" : "returning", outbound, execution, homebound };
}
