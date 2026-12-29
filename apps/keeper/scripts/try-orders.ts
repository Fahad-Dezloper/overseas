/**
 * Places real testnet orders from a brand new wallet. Needs no keys: it makes a throwaway wallet and funds it for free.
 *
 *   1. Stellar route: 10 USDC to EURC and back, through the swap router.
 *   2. Base route: 10 USDC to PAXG and back. A running relayer delivers these; the hosted one does it by default.
 *
 * Usage: pnpm --filter @overseas/keeper try
 */
import { gatewayClient, ORDER_LIFETIME_SECONDS, placeOrder, quoteBuy, quoteSell, readPools, REMOTE, remoteAsset, remoteHoldings, type RemoteQuote, routerClient, sleep, splitRoute, TESTNET, toContractLegs, trackOrder, TxSender } from "@overseas/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { formatUnits } from "viem";
import { config, testnetServer } from "../src/lib/env.js";
import { retry } from "../src/lib/retry.js";
import { buyUsdc } from "../src/lib/usdc.js";

const TEN_USDC = 10_000_000n; // 6 decimals, as Circle counts it. Contracts on Stellar use 7.
const TIMEOUT_MS = 240_000;
const net = config.testnet;
const remote = REMOTE.testnet;
const now = () => Math.floor(Date.now() / 1000);
const link = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

const wallet = Keypair.random();
const address = wallet.publicKey();
const funded = await fetch(`https://friendbot.stellar.org?addr=${address}`);
if (!funded.ok) throw new Error(`friendbot refused: ${funded.status}`);
await buyUsdc(wallet, address, 25);
console.log(`wallet ${address} has free XLM and 25 USDC`);

const sender = new TxSender({ server: testnetServer(), passphrase: net.passphrase, keypair: wallet });

// ---- Stellar route
const router = routerClient(net, config.contracts.router, sender.clientOptions());
const pool = TESTNET.router.pools.EURC!;
const eurc = TESTNET.router.tokens.EURC!;

async function swap(label: string, tokenIn: string, tokenOut: string, amount: bigint): Promise<bigint> {
  const started = Date.now();
  const legs = splitRoute(await readPools(net, TESTNET.router.aquarius, pool, tokenIn, tokenOut), amount);
  const quoted = legs.reduce((sum, leg) => sum + leg.amountOut, 0n);
  const { hash, value } = await sender.send(label, () =>
    router.swap({
      user: address, token_in: tokenIn, token_out: tokenOut, amount_in: amount, min_out: (quoted * 995n) / 1000n,
      legs: toContractLegs(legs, tokenIn, tokenOut, pool), deadline: BigInt(now() + 180),
      allow_unchecked: true, // the euro has no oracle price at weekends
    }),
  );
  console.log(`${label}: received ${formatUnits(value, 7)} in ${Math.round((Date.now() - started) / 1000)}s ${link(hash)}`);
  return value;
}

const { usdc } = config.contracts;
const euros = await swap("Stellar, USDC to EURC", usdc, eurc, TEN_USDC * 10n);
await swap("Stellar, EURC to USDC", eurc, usdc, euros);

// ---- Base route
const paxg = remoteAsset(remote, "PAXG");
const gateway = gatewayClient(net, remote.stellar.gateway!, sender.clientOptions());
const gold = async () => (await retry(() => remoteHoldings(remote, address)))?.assets.PAXG ?? 0n;

async function order(label: string, quote: RemoteQuote): Promise<void> {
  const started = Date.now();
  const { hash } = await sender.send(label, () => placeOrder(gateway, address, quote, now()));
  let status = await trackOrder(remote, hash);
  while (status.stage !== "done") {
    if (Date.now() - started > TIMEOUT_MS) throw new Error(`${label}: still "${status.stage}" after ${TIMEOUT_MS / 1000}s. Is a relayer running? A purchase can be refunded ${ORDER_LIFETIME_SECONDS}s after it was signed.`);
    await sleep(2_000);
    status = await trackOrder(remote, hash, status);
  }
  console.log(`${label}: ${status.execution?.outcome.kind} in ${Math.round((Date.now() - started) / 1000)}s ${link(hash)}`);
}

await order("Base, USDC to PAXG", await quoteBuy(remote, paxg, TEN_USDC));
const bought = await gold();
if (bought === 0n) throw new Error("the purchase did not fill");
console.log(`holds ${formatUnits(bought, paxg.decimals)} PAXG on Base`);
await order("Base, PAXG to USDC", await quoteSell(remote, paxg, bought));
if ((await gold()) !== 0n) throw new Error("the sale did not fill");
console.log("ALL ORDERS WORKED");
