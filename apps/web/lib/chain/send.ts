/**
 * Sends a signed Stellar transaction and finds out what became of it.
 *
 * A lost connection says nothing about the transaction: it may have arrived. Calling that a failure invites
 * the user to order twice, so anything uncertain is "unknown" and never "failed". Sending the same signed
 * transaction again is safe, because Stellar accepts each one only once.
 */
import { type FeeBumpTransaction, rpc, type Transaction } from "@stellar/stellar-sdk";

export type Sent =
  | { state: "success" }
  /** On Stellar, and it failed there. Only the network fee was used. */
  | { state: "failed" }
  /** Refused before it reached the ledger. Nothing happened and nothing will. */
  | { state: "refused"; reason: string }
  | { state: "unknown" };

export type SendServer = Pick<rpc.Server, "sendTransaction" | "getTransaction">;

export const NOT_CONFIRMED = "Stellar has not confirmed this yet. It may still go through, so check your history before trying again.";
export const BUSY = "Stellar is busy. Nothing was sent. Please try again.";

const SEND_TRIES = 4;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function sendSigned(server: SendServer, tx: Transaction | FeeBumpTransaction, { seconds = 60, wait = pause } = {}): Promise<Sent> {
  const hash = Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("");
  /** An attempt without an answer may have arrived. */
  let mayHaveArrived = false;
  for (let i = 1; ; i++) {
    try {
      const { status, errorResult } = await server.sendTransaction(tx);
      if (status === "PENDING" || status === "DUPLICATE") break;
      // Once an earlier copy may be in, a refusal can simply mean that it was used. Look instead.
      if (mayHaveArrived) break;
      if (status === "ERROR") return { state: "refused", reason: `Stellar did not accept the transaction (${errorResult?.result.type ?? "unknown"}). No money moved.` };
      if (i === SEND_TRIES) return { state: "refused", reason: BUSY };
    } catch {
      mayHaveArrived = true;
      if (i === SEND_TRIES) break;
    }
    await wait(1_000 * i);
  }
  for (let i = 0; i < seconds; i++) {
    try {
      const { status } = await server.getTransaction(hash);
      if (status === rpc.Api.GetTransactionStatus.SUCCESS) return { state: "success" };
      if (status === rpc.Api.GetTransactionStatus.FAILED) return { state: "failed" };
    } catch {
      // offline for a moment: keep looking
    }
    await wait(1_000);
  }
  return { state: "unknown" };
}
