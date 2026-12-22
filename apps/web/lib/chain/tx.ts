/**
 * Transactions signed by the connected wallet (testnet only). Contract calls go through the SDK's
 * generated exchange client: simulate → sign in the wallet → send → wait. Every step is reported
 * with a toast that ends in a stellar.expert link or a plain-language error.
 */
import { Asset, BASE_FEE, Horizon, Operation, rpc, TransactionBuilder, type contract, type xdr } from "@stellar/stellar-sdk";
import { contractErrorCode, ContractCallError, exchangeClient, unwrap, view, type Exchange } from "@orbitfx/sdk";
import { API_URL, CONTRACTS, explorer, NETWORK, USDC_ASSET } from "../config";
import { toast, updateToast } from "../toast";
import { friendlyError } from "./errors";
import { signAuth, signTx, wallet } from "./wallet";

export const USDC = new Asset(USDC_ASSET.code, USDC_ASSET.issuer);
export const horizon = new Horizon.Server(NETWORK.horizonUrl);
export const net = { rpcUrl: NETWORK.rpcUrl, passphrase: NETWORK.passphrase };

/** Read-only exchange client (simulation only). */
export const readExchange = exchangeClient(net, CONTRACTS.exchange);

/** Generated-client options that sign with the connected wallet. */
export function walletSigning(address: string) {
  return {
    publicKey: address,
    signTransaction: async (xdrStr: string) => ({ signedTxXdr: await signTx(xdrStr, address), signerAddress: address }),
    signAuthEntry: async (entry: string) => ({ signedAuthEntry: await signAuth(entry, address), signerAddress: address }),
  };
}

function requireAddress(): string {
  const w = wallet.get();
  if (w.status !== "connected" || !w.address) throw new Error("Connect a wallet first.");
  return w.address;
}

export interface TxResult<T> {
  hash: string;
  value: T;
}

/**
 * Run an exchange write with status toasts. `build` receives a client bound to the wallet.
 * Returns undefined when the call failed (the toast already explains why).
 */
export async function contractTx<T>(
  label: string,
  build: (ex: Exchange.Client, address: string) => Promise<contract.AssembledTransaction<T>>,
): Promise<TxResult<ReturnType<typeof unwrap<T>>> | undefined> {
  return walletTx(label, (address) => build(exchangeClient(net, CONTRACTS.exchange, walletSigning(address)), address));
}

/** The same for any contract. */
export async function walletTx<T>(
  label: string,
  build: (address: string) => Promise<contract.AssembledTransaction<T>>,
): Promise<TxResult<ReturnType<typeof unwrap<T>>> | undefined> {
  const id = toast({ kind: "pending", title: label, body: "Simulating…" });
  try {
    const address = requireAddress();
    const tx = await build(address);
    const sim = tx.simulation;
    if (sim && rpc.Api.isSimulationError(sim)) {
      const code = contractErrorCode(sim.error);
      throw code !== undefined ? new ContractCallError(code, label) : new Error(sim.error);
    }
    // Surface a contract `Err` returned by the simulation before asking for a signature.
    unwrap(label, tx.result);
    updateToast(id, { body: "Confirm in your wallet…" });
    const sent = await tx.signAndSend();
    const hash = sent.sendTransactionResponse?.hash ?? "";
    const value = unwrap(label, sent.result);
    updateToast(id, { kind: "success", body: "Confirmed on testnet.", href: hash ? explorer.tx(hash) : undefined, hrefLabel: "View on stellar.expert" });
    return { hash, value };
  } catch (e) {
    updateToast(id, { kind: "error", body: friendlyError(e) });
    return undefined;
  }
}

/** Build, sign and submit a classic (non-contract) transaction. */
export async function classicTx(label: string, ops: (account: Horizon.AccountResponse) => xdr.Operation[] | Promise<xdr.Operation[]>): Promise<string | undefined> {
  const id = toast({ kind: "pending", title: label, body: "Preparing…" });
  try {
    const address = requireAddress();
    const account = await horizon.loadAccount(address);
    const list = await ops(account);
    const b = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase }).setTimeout(120);
    list.forEach((op) => b.addOperation(op));
    updateToast(id, { body: "Confirm in your wallet…" });
    const signed = await signTx(b.build().toXDR(), address);
    updateToast(id, { body: "Submitting…" });
    const res = await horizon.submitTransaction(TransactionBuilder.fromXDR(signed, NETWORK.passphrase));
    updateToast(id, { kind: "success", body: "Confirmed on testnet.", href: explorer.tx(res.hash), hrefLabel: "View on stellar.expert" });
    return res.hash;
  } catch (e) {
    const codes = (e as { response?: { data?: { extras?: { result_codes?: unknown } } } }).response?.data?.extras?.result_codes;
    updateToast(id, { kind: "error", body: codes ? friendlyError(new Error(JSON.stringify(codes))) : friendlyError(e) });
    return undefined;
  }
}

// ------------------------------------------------------------------ account

export interface AccountInfo {
  exists: boolean;
  xlm: number;
  hasUsdcTrust: boolean;
  usdc: number;
  balances: Horizon.HorizonApi.BalanceLine[];
}

export async function loadAccountInfo(address: string): Promise<AccountInfo> {
  try {
    const acc = await horizon.loadAccount(address);
    const xlm = Number(acc.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
    const line = acc.balances.find((b) => "asset_code" in b && b.asset_code === USDC_ASSET.code && b.asset_issuer === USDC_ASSET.issuer);
    return { exists: true, xlm, hasUsdcTrust: !!line, usdc: line ? Number(line.balance) : 0, balances: acc.balances };
  } catch (e) {
    if ((e as { response?: { status?: number } }).response?.status === 404) return { exists: false, xlm: 0, hasUsdcTrust: false, usdc: 0, balances: [] };
    throw e;
  }
}

export async function fundWithFriendbot(address: string): Promise<boolean> {
  const id = toast({ kind: "pending", title: "Funding account with test XLM", body: "Asking friendbot…" });
  try {
    const res = await fetch(`${NETWORK.friendbot}/?addr=${encodeURIComponent(address)}`);
    if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`);
    updateToast(id, { kind: "success", body: "10,000 test XLM received." });
    return true;
  } catch (e) {
    updateToast(id, { kind: "error", body: friendlyError(e) });
    return false;
  }
}

export function addUsdcTrustline(): Promise<string | undefined> {
  return classicTx("Add test-USDC trustline", () => [Operation.changeTrust({ asset: USDC })]);
}

/**
 * Test USDC: ask the API faucet if it has one, otherwise swap test XLM for test USDC on the
 * testnet DEX (a path payment to yourself).
 */
export async function getTestUsdc(address: string, xlmToSwap = 2000): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/faucet`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { hash?: string; amount?: string | number };
      toast({ kind: "success", title: "Test USDC received", body: body.amount ? `${body.amount} USDC` : undefined, href: body.hash ? explorer.tx(body.hash) : undefined, hrefLabel: "View on stellar.expert" });
      return true;
    }
  } catch {
    // no faucet endpoint: fall through to the DEX swap
  }
  const quote = await horizon.strictSendPaths(Asset.native(), xlmToSwap.toFixed(7), [USDC]).call();
  const best = quote.records.sort((a, b) => Number(b.destination_amount) - Number(a.destination_amount))[0];
  if (!best) {
    toast({ kind: "error", title: "No test-USDC route", body: "The testnet XLM/USDC book is empty right now." });
    return false;
  }
  const min = (Number(best.destination_amount) * 0.98).toFixed(7);
  const hash = await classicTx(`Swap ${xlmToSwap.toLocaleString()} test XLM → ~${Number(best.destination_amount).toFixed(2)} test USDC`, () => [
    Operation.pathPaymentStrictSend({
      sendAsset: Asset.native(),
      sendAmount: xlmToSwap.toFixed(7),
      destination: address,
      destAsset: USDC,
      destMin: min,
      path: best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))),
    }),
  ]);
  return !!hash;
}

// ------------------------------------------------------------------ reads

export const readConfig = () => view("config", () => readExchange.config());
export const readShares = (owner: string) => view("shares", () => readExchange.shares({ owner }));
export const readPendingWithdrawals = (owner: string) => view("pending_withdrawal", () => readExchange.pending_withdrawal({ owner }));
