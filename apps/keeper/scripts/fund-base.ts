/**
 * Moves Circle's test USDC from a Stellar test account to the Base Sepolia deployer, to fill the demo pools.
 *
 * Usage: pnpm --filter @overseas/keeper base:fund <identity> <usdc>
 *        pnpm --filter @overseas/keeper base:fund --finish <stellar tx>     (if it stopped after the first half)
 */
import { fileURLToPath } from "node:url";
import { FEE_BID, REMOTE, sleep } from "@overseas/sdk";
import { Address, Asset, type Keypair, nativeToScVal, Operation, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { createPublicClient, createWalletClient, hexToBytes, http, pad, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { loadKeypair } from "../src/lib/keys.js";

const TOKEN_MESSENGER = "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP";
const BASE_DOMAIN = 6;
const STELLAR_DOMAIN = 27;
const FINALIZED = 2000;

process.loadEnvFile(fileURLToPath(new URL("../../../.env.testnet", import.meta.url)));
const net = REMOTE.testnet;
const account = privateKeyToAccount(process.env.BASE_SEPOLIA_KEY as Hex);
const server = new rpc.Server(net.stellar.rpcUrl);

async function invoke(from: Keypair, contract: string, fn: string, args: xdr.ScVal[]): Promise<string> {
  const tx = new TransactionBuilder(await server.getAccount(from.publicKey()), { fee: FEE_BID, networkPassphrase: net.stellar.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(60)
    .build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(from);
  const { hash } = await server.sendTransaction(ready);
  const done = await server.pollTransaction(hash, { attempts: 60, sleepStrategy: () => 1000 });
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`${fn} ${hash}: ${done.status}`);
  return hash;
}

async function burn(from: Keypair, usdc: number): Promise<string> {
  const [code, issuer] = net.stellar.usdcAsset.split(":") as [string, string];
  const token = new Asset(code, issuer).contractId(net.stellar.passphrase);
  const amount = nativeToScVal(BigInt(Math.round(usdc * 1e7)), { type: "i128" });
  const me = Address.fromString(from.publicKey()).toScVal();
  const bytes32 = (hex: Hex) => nativeToScVal(Buffer.from(hexToBytes(pad(hex, { size: 32 }))), { type: "bytes" });
  const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
  const { sequence } = await server.getLatestLedger();
  await invoke(from, token, "approve", [me, Address.fromString(TOKEN_MESSENGER).toScVal(), amount, u32(sequence + 200)]);
  return invoke(from, TOKEN_MESSENGER, "deposit_for_burn", [
    me, amount, u32(BASE_DOMAIN), bytes32(account.address), Address.fromString(token).toScVal(),
    bytes32("0x00"), nativeToScVal(0n, { type: "i128" }), u32(FINALIZED),
  ]);
}

async function attested(stellarTx: string): Promise<{ message: Hex; attestation: Hex }> {
  for (let i = 0; i < 90; i++) {
    const res = await fetch(`${net.attestations}/v2/messages/${STELLAR_DOMAIN}?transactionHash=${stellarTx}`, { signal: AbortSignal.timeout(15_000) });
    if (res.ok) {
      const { messages } = (await res.json()) as { messages: { status: string; message: Hex; attestation: Hex }[] };
      const m = messages.find((x) => x.status === "complete");
      if (m) return m;
    }
    await sleep(2_000);
  }
  throw new Error("Circle has not confirmed the transfer yet");
}

const [identity, value] = process.argv.slice(2);
if (!identity || !value) throw new Error("Usage: base:fund <identity> <usdc>, or base:fund --finish <stellar tx>");
const stellarTx = identity === "--finish" ? value : await burn(loadKeypair(identity), Number(value));
console.log(`sent from Stellar: ${stellarTx}`);
const { message, attestation } = await attested(stellarTx);
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(net.base.rpcUrl) });
const hash = await wallet.writeContract({
  address: net.base.messageTransmitter,
  abi: parseAbi(["function receiveMessage(bytes message, bytes attestation) returns (bool)"]),
  functionName: "receiveMessage",
  args: [message, attestation],
});
const receipt = await createPublicClient({ chain: baseSepolia, transport: http(net.base.rpcUrl) }).waitForTransactionReceipt({ hash });
if (receipt.status !== "success") throw new Error(`Base refused the transfer: ${hash}`);
console.log(`received on Base: ${hash}`);
