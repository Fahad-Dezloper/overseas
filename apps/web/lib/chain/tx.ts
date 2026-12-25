/**
 * Transactions signed by the connected wallet. Contract calls (testnet swap router) are simulated
 * first; classic Stellar operations are built, signed and submitted. Every step is reported with a
 * toast that ends in an explorer link or a sentence explaining what went wrong.
 */
import { Asset as StellarAsset, Horizon, Operation, rpc, TransactionBuilder, type contract, type xdr } from "@stellar/stellar-sdk";
import { contractErrorCode, ContractCallError, FEE_BID, unwrap } from "@overseas/sdk";
import { explorer, FRIENDBOT_URL, NETWORKS, type NetworkId } from "../config";
import { network } from "../network";
import { toast, updateToast } from "../toast";
import { friendlyError } from "./errors";
import { NOT_CONFIRMED, sendSigned } from "./send";
import { isWrongNetwork, signAuth, signTx, wallet } from "./wallet";

export const testnetRpc = { rpcUrl: NETWORKS.testnet.rpcUrl, passphrase: NETWORKS.testnet.passphrase };

const servers = new Map<NetworkId, Horizon.Server>();
const horizon = (n: NetworkId) => {
  let s = servers.get(n);
  if (!s) servers.set(n, (s = new Horizon.Server(NETWORKS[n].horizonUrl)));
  return s;
};

/** Seconds the user has to sign. */
const SIGN_WINDOW = 180;

export type OrderResult = { ok: true; hash: string; href: string } | { ok: false; error: string };

/** Generated-client options that sign with the connected wallet (testnet contracts only). */
export function walletSigning(address: string) {
  return {
    publicKey: address,
    signTransaction: async (x: string) => {
      const signedTxXdr = await signTx("testnet", x, address);
      assertSame("testnet", x, signedTxXdr);
      return { signedTxXdr, signerAddress: address };
    },
    signAuthEntry: async (entry: string) => ({ signedAuthEntry: await signAuth("testnet", entry, address), signerAddress: address }),
  };
}

function requireAddress(n: NetworkId): string {
  const w = wallet.get();
  if (w.status !== "connected" || !w.address) throw new Error("Connect a wallet first.");
  if (network.get() !== n) throw new Error("The network was changed. Check the order and try again.");
  if (isWrongNetwork(w, n)) throw new Error(`Your wallet is on another network. Switch it to ${NETWORKS[n].label} and try again.`);
  return w.address;
}

/** Runs one order with a toast that follows it to the end. */
async function tracked(n: NetworkId, label: string, run: (step: (body: string) => void) => Promise<string>): Promise<OrderResult> {
  const id = toast({ kind: "pending", title: label, body: "Preparing…" });
  try {
    const hash = await run((body) => updateToast(id, { body }));
    const href = explorer.tx(n, hash);
    updateToast(id, { kind: "success", body: "Confirmed on Stellar.", href, hrefLabel: "View transaction" });
    return { ok: true, hash, href };
  } catch (e) {
    const error = friendlyError(e);
    updateToast(id, { kind: "error", body: error });
    return { ok: false, error };
  }
}

/** Simulate, sign and send a testnet contract call. */
export function walletTx<T>(label: string, build: (address: string) => Promise<contract.AssembledTransaction<T>>): Promise<OrderResult> {
  return tracked("testnet", label, async (step) => {
    const tx = await build(requireAddress("testnet"));
    const sim = tx.simulation;
    if (sim && rpc.Api.isSimulationError(sim)) {
      const code = contractErrorCode(sim.error);
      throw code !== undefined ? new ContractCallError(code, label) : new Error(sim.error);
    }
    unwrap(label, tx.result); // an error returned by the simulation is shown before asking for a signature
    step("Confirm in your wallet…");
    await tx.sign();
    step("Sending…");
    const sent = await sendSigned(new rpc.Server(testnetRpc.rpcUrl), tx.signed!);
    if (sent.state === "refused") throw new Error(sent.reason);
    if (sent.state === "failed") throw new Error("This did not go through on Stellar, most likely because the price moved. Nothing was swapped.");
    if (sent.state === "unknown") throw new Error(NOT_CONFIRMED);
    return hex(tx.signed!.hash());
  });
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** Fails unless the wallet returned the transaction it was asked to sign. */
export function assertSame(n: NetworkId, unsigned: string, signed: string): void {
  const hash = (x: string) => hex(TransactionBuilder.fromXDR(x, NETWORKS[n].passphrase).hash());
  if (hash(unsigned) !== hash(signed)) throw new Error("The wallet returned a different transaction, so it was not sent.");
}

/** Build, sign and submit classic Stellar operations. */
export function classicTx(n: NetworkId, label: string, ops: (account: Horizon.AccountResponse) => xdr.Operation[] | Promise<xdr.Operation[]>): Promise<OrderResult> {
  return tracked(n, label, async (step) => {
    const address = requireAddress(n);
    const account = await horizon(n).loadAccount(address);
    const b = new TransactionBuilder(account, { fee: FEE_BID, networkPassphrase: NETWORKS[n].passphrase }).setTimeout(SIGN_WINDOW);
    for (const op of await ops(account)) b.addOperation(op);
    const built = b.build();
    const hash = hex(built.hash());
    step("Confirm in your wallet…");
    const signedXdr = await signTx(n, built.toXDR(), address);
    assertSame(n, built.toXDR(), signedXdr);
    const signed = TransactionBuilder.fromXDR(signedXdr, NETWORKS[n].passphrase);
    step("Sending…");
    try {
      return (await horizon(n).submitTransaction(signed)).hash;
    } catch (e) {
      // A timeout is not a failure: the transaction may still land, so look before reporting.
      if ((e as { response?: { data?: { extras?: { result_codes?: unknown } } } }).response?.data?.extras?.result_codes) throw e;
      step("Waiting for Stellar to confirm…");
      return await waitFor(n, hash);
    }
  });
}

async function waitFor(n: NetworkId, hash: string): Promise<string> {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 5_000));
    try {
      const tx = await horizon(n).transactions().transaction(hash).call();
      if (tx.successful) return hash;
      throw new Error("The transaction failed on Stellar. Nothing was swapped.");
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("The transaction failed")) throw e;
    }
  }
  throw new Error(NOT_CONFIRMED);
}

// ------------------------------------------------------------------ testnet account setup

/** Test USDC bought in one go. */
export const TEST_USDC = 200;

async function friendbot(address: string): Promise<void> {
  const id = toast({ kind: "pending", title: "Getting test XLM", body: "Asking Stellar's testnet faucet…" });
  try {
    const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    // The faucet can refuse or time out for an account that does exist by now, so ask Stellar.
    if (!res?.ok && !(await accountExists(address))) throw new Error("The testnet faucet did not answer. Try again in a minute.");
    updateToast(id, { kind: "success", body: "Your test account has XLM." });
  } catch (e) {
    updateToast(id, { kind: "error", body: friendlyError(e) });
    throw e;
  }
}

const accountExists = (address: string) =>
  horizon("testnet")
    .loadAccount(address)
    .then(() => true)
    .catch(() => false);

/**
 * Everything a new test wallet needs: free XLM from Stellar's faucet, then one signature that allows
 * Circle's test USDC and buys some with that XLM on the testnet exchange. Testnet only, no value.
 */
export async function getTestMoney(address: string, funded: boolean): Promise<void> {
  if (!funded) {
    try {
      await friendbot(address);
    } catch {
      return; // already shown
    }
  }
  const { code, issuer } = NETWORKS.testnet.usdc;
  const usdc = new StellarAsset(code, issuer);
  const amount = TEST_USDC.toFixed(7);
  await classicTx("testnet", `Get ${TEST_USDC} test USDC`, async (account) => {
    const { records } = await horizon("testnet").strictReceivePaths([StellarAsset.native()], usdc, amount).call();
    const best = records.sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
    if (!best) throw new Error("Nobody is selling test USDC right now. Try again later.");
    const trusted = account.balances.some((b) => "asset_code" in b && b.asset_code === code && b.asset_issuer === issuer);
    return [
      ...(trusted ? [] : [Operation.changeTrust({ asset: usdc })]),
      Operation.pathPaymentStrictReceive({
        sendAsset: StellarAsset.native(),
        sendMax: (Number(best.source_amount) * 1.02).toFixed(7),
        destination: account.accountId(),
        destAsset: usdc,
        destAmount: amount,
        path: best.path.map((p) => (p.asset_type === "native" ? StellarAsset.native() : new StellarAsset(p.asset_code, p.asset_issuer))),
      }),
    ];
  });
}
