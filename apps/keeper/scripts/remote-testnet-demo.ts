/**
 * Proves the Base route end to end on test networks, with real transactions on both chains:
 * a buy, an order that cannot fill and is refunded, and a sale back to USDC on Stellar.
 *
 * Usage: pnpm --filter @overseas/keeper remote:demo [symbol] [usdc]     (stop `remote` first: it uses the same keys)
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gatewayClient, isRefund, NETWORKS, ORDER_LIFETIME_SECONDS, placeOrder, quoteBuy, quoteSell, REMOTE, remoteAsset, remoteHoldings, type RemoteQuote, sleep, TxSender } from "@overseas/sdk";
import { Horizon, rpc } from "@stellar/stellar-sdk";
import { formatUnits, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadKeypair } from "../src/lib/keys.js";
import { logger } from "../src/lib/log.js";
import { Relay } from "../src/remote/relay.js";
import { Store } from "../src/remote/store.js";

const [symbol = "PAXG", usdc = "10"] = process.argv.slice(2);
process.loadEnvFile(fileURLToPath(new URL("../../../.env.testnet", import.meta.url)));

const net = REMOTE.testnet;
const asset = remoteAsset(net, symbol);
const trader = loadKeypair("orbitfx-trader");
const server = new rpc.Server(net.stellar.rpcUrl);
const horizon = new Horizon.Server(NETWORKS.testnet.horizonUrl);
const sender = new TxSender({ server, passphrase: net.stellar.passphrase, keypair: trader });
const gateway = gatewayClient({ rpcUrl: net.stellar.rpcUrl, passphrase: net.stellar.passphrase }, net.stellar.gateway!, sender.clientOptions());
const store = new Store(join(mkdtempSync(join(tmpdir(), "remote-demo-")), "jobs.json"));
store.data.ledger = (await server.getLatestLedger()).sequence - 1;
const relay = new Relay({
  net, store, log: logger("relay"), subsidise: true,
  account: privateKeyToAccount(process.env.BASE_SEPOLIA_KEY as Hex), stellar: loadKeypair("orbitfx-keeper"),
});

const usdcOnStellar = async () => {
  const [code, issuer] = net.stellar.usdcAsset.split(":");
  const line = (await horizon.loadAccount(trader.publicKey())).balances.find((b) => "asset_code" in b && b.asset_code === code && b.asset_issuer === issuer);
  return Number(line?.balance ?? 0);
};

async function order(label: string, quote: RemoteQuote, lifetime = ORDER_LIFETIME_SECONDS) {
  const started = Date.now();
  const before = await usdcOnStellar();
  const { hash } = await sender.send(label, () => placeOrder(gateway, trader.publicKey(), quote, Math.floor(Date.now() / 1000) - ORDER_LIFETIME_SECONDS + lifetime));
  while (store.data.jobs[hash]?.status?.stage !== "done") {
    if (Date.now() - started > 240_000) throw new Error(`${label} did not finish: ${JSON.stringify(store.data.jobs[hash], (_k, v) => (typeof v === "bigint" ? `${v}` : v))}`);
    await relay.tick();
    await sleep(1_000);
  }
  const { status, mintTx } = store.data.jobs[hash]!;
  const change = (await usdcOnStellar()) - before;
  console.log(JSON.stringify({ label, seconds: Math.round((Date.now() - started) / 1000), stellar: hash, base: status!.execution?.hash, payout: mintTx, outcome: status!.execution?.outcome.kind, usdcChange: change.toFixed(7) }, null, 1));
  return status!;
}

const held = async () => (await remoteHoldings(net, trader.publicKey()))!.assets[symbol]!;
const amount = BigInt(Math.round(Number(usdc) * 1e6));

const start = await held();
const quote = await quoteBuy(net, asset, amount);
const bought = await order("buy", quote);
if (bought.execution?.outcome.kind !== "bought") throw new Error("The buy did not fill");
const got = (await held()) - start;
if (got !== bought.execution.outcome.received || got < quote.minOut) throw new Error("The account does not hold what was bought");
console.log(`holds ${formatUnits(got, asset.decimals)} ${symbol} on Base (quoted ${formatUnits(quote.amountOut, asset.decimals)})`);

const impossible = await order("refund", { ...quote, minOut: quote.minOut * 2n }, 60);
if (!isRefund(impossible)) throw new Error("The impossible order was not refunded");

const sold = await order("sell", await quoteSell(net, asset, got));
if (sold.execution?.outcome.kind !== "sold" || (await held()) !== start) throw new Error("The sale did not complete");
console.log("Round trip complete.");
