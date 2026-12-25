/**
 * TESTNET pools and proof swaps for the swap router. Safe to run again: it creates missing pools,
 * moves drifted ones back to the live price, tops up shallow ones, then runs the swaps.
 *
 *   1. `orbitfx-demo-mm` funds demo EURC, GOLD and CETES pools on Soroswap and Aquarius.
 *   2. A new account that has never held EURC buys it with one signature, split over both venues.
 *   3. The router refuses a minimum it cannot meet, and a pool price far from the oracle.
 *   4. The account sells the EURC back.
 *
 * Steps 2 to 4 need fresh oracle rounds: run `pnpm --filter @overseas/keeper relayer` alongside.
 * Usage: pnpm --filter @overseas/keeper router:demo
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Asset, contract, Horizon, Keypair, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { ContractCallError, ErrorCode, FEE_BID, NETWORKS, PRICE_SCALE, readPools, routerClient, sleep, sortTokens, splitRoute, TESTNET, toContractLegs, TxSender, view, type RouterPool } from "@overseas/sdk";
import { config, testnetServer } from "../src/lib/env.js";
import { loadKeypair } from "../src/lib/keys.js";
import { buyUsdc } from "../src/lib/usdc.js";
import { PRIMARY_FEEDS, readFeeds } from "../src/relayer/feeds.js";

const DEPLOY = new URL("../../../deployments/testnet.json", import.meta.url);
const net = config.testnet;
const horizon = new Horizon.Server(net.horizonUrl);
const server = testnetServer();
const { usdc } = config.contracts;
const { soroswap, aquarius, tokens } = TESTNET.router;
const FEE_BPS = 30;
/** USDC side of each pool. Two pools per asset. Deep enough that a few hundred USDC barely moves the price. */
const DEPTH: Record<string, number> = { EURC: 15_000, GOLD: 15_000, CETES: 5_000 };
const LISTED_DEPTH = Object.values(DEPTH).reduce((a, b) => a + b, 0) * 2;
/** Pools further than this from the live price are moved back. */
const DRIFT_BPS = 50;
const unit = (n: number) => BigInt(Math.round(n * 1e7));
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 300);
const txs: Record<string, string> = {};

// The venues' own interfaces, read from the chain.
interface VenueMethods {
  add_liquidity(a: object): Promise<contract.AssembledTransaction<unknown>>;
  router_pair_for(a: object): Promise<contract.AssembledTransaction<string>>;
  swap_exact_tokens_for_tokens(a: object): Promise<contract.AssembledTransaction<unknown>>;
  init_standard_pool(a: object): Promise<contract.AssembledTransaction<[Uint8Array, string]>>;
  deposit(a: object): Promise<contract.AssembledTransaction<unknown>>;
  swap_chained(a: object): Promise<contract.AssembledTransaction<bigint>>;
  get_pools(a: object): Promise<contract.AssembledTransaction<[Uint8Array, string][]>>;
}
const venue = (contractId: string, s: TxSender) => contract.Client.from<VenueMethods>({ contractId, rpcUrl: net.rpcUrl, networkPassphrase: net.passphrase, ...s.clientOptions() });

async function classic(signer: Keypair, ops: xdr.Operation[]): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const b = new TransactionBuilder(await horizon.loadAccount(signer.publicKey()), { fee: FEE_BID, networkPassphrase: net.passphrase }).setTimeout(60);
      ops.forEach((op) => b.addOperation(op));
      const tx = b.build();
      tx.sign(signer);
      return (await horizon.submitTransaction(tx)).hash;
    } catch (e) {
      const codes = JSON.stringify((e as { response?: { data?: unknown } }).response?.data ?? String(e));
      if (attempt >= 4 || !codes.includes("tx_bad_seq")) throw new Error(codes);
      await sleep(2000);
    }
  }
}

// ---- prices: live mainnet rounds, and the mainnet DEX for CETES, which has no feed
const { readings } = await readFeeds(config.mainnet, PRIMARY_FEEDS);
const feed = (m: string) => {
  const r = readings.find((x) => x.market === m);
  if (!r) throw new Error(`no ${m} price`);
  return Number(r.price) / Number(PRICE_SCALE);
};
const cetesPath = await new Horizon.Server(NETWORKS.mainnet.horizonUrl)
  .strictSendPaths(new Asset("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"), "100", [new Asset("CETES", "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC")])
  .call();
const PRICES: Record<string, number> = { EURC: feed("EUR"), GOLD: feed("XAU"), CETES: 100 / Math.max(...cetesPath.records.map((r) => Number(r.destination_amount))) };
console.log("prices", PRICES);

// ---- 1. pools
const issuer = loadKeypair("orbitfx-demo-issuer");
const mm = loadKeypair("orbitfx-demo-mm");
const mmSender = new TxSender({ server, passphrase: net.passphrase, keypair: mm });
const [soro, aqua] = await Promise.all([venue(soroswap, mmSender), venue(aquarius, mmSender)]);
const asset = (code: string) => new Asset(code, issuer.publicKey());
const usdcAsset = new Asset(...(TESTNET.usdcAsset.split(":") as [string, string]));

const pools: Record<string, RouterPool> = { ...TESTNET.router.pools };
if (Object.keys(tokens).some((c) => !pools[c])) {
  // Aquarius charges a small AQUA fee per new pool.
  const AQUA = new Asset("AQUA", "GAHPYWLK6YRN7CVYZOO4H3VDRZ7PVF5UJGLZCSPAEIKJE2XSWF5LAGER");
  await classic(mm, [Operation.changeTrust({ asset: AQUA })]);
  const xlm = Asset.native().contractId(net.passphrase);
  const aquaSac = AQUA.contractId(net.passphrase);
  const pair = sortTokens(xlm, aquaSac);
  const xlmPools = await view("get_pools", () => aqua.get_pools({ tokens: pair }));
  // Several test pools exist and some are empty: use the first that can fill.
  let paid = false;
  for (const [hash] of xlmPools) {
    try {
      await mmSender.send("swap_chained", () => aqua.swap_chained({ user: mm.publicKey(), swaps_chain: [[pair, hash, aquaSac]], token_in: xlm, in_amount: unit(200), out_min: unit(3) }));
      paid = true;
      break;
    } catch (e) {
      console.log(`XLM/AQUA pool skipped: ${(e as Error).message.slice(0, 80)}`);
    }
  }
  if (!paid) throw new Error("no testnet XLM/AQUA pool to buy the pool fee from");
}

/** Adds what is missing to reach the wanted depth, at the live price. */
async function deposit(code: string, token: string, pool: string, venueName: "soroswap" | "aquarius", have: number): Promise<string | undefined> {
  const missing = DEPTH[code]! - have;
  if (missing < DEPTH[code]! * 0.1) return;
  const [a, b] = sortTokens(usdc, token);
  const amounts = [a, b].map((t) => (t === usdc ? unit(missing) : unit(missing / PRICES[code]!))) as [bigint, bigint];
  await buyUsdc(mm, mm.publicKey(), missing * 1.01);
  await classic(issuer, [Operation.payment({ destination: mm.publicKey(), asset: asset(code), amount: ((missing * 1.01) / PRICES[code]!).toFixed(7) })]);
  const { hash } = venueName === "soroswap"
    ? await mmSender.send("add_liquidity", () => soro.add_liquidity({ token_a: a, token_b: b, amount_a_desired: amounts[0], amount_b_desired: amounts[1], amount_a_min: 0n, amount_b_min: 0n, to: mm.publicKey(), deadline: deadline() }))
    : await mmSender.send("deposit", () => aqua.deposit({ user: mm.publicKey(), tokens: [a, b], pool_index: Buffer.from(pool, "hex"), desired_amounts: amounts, min_shares: 0n }));
  console.log(`${code}: added ${missing.toFixed(0)} USDC of depth to ${venueName}`);
  return hash;
}
console.log(`pools hold up to ${LISTED_DEPTH} USDC in total`);

for (const [code, token] of Object.entries(tokens)) {
  const price = PRICES[code]!;
  if (!pools[code]) {
    const [a, b] = sortTokens(usdc, token);
    const init = await mmSender.send("init_standard_pool", () => aqua.init_standard_pool({ user: mm.publicKey(), tokens: [a, b], fee_fraction: FEE_BPS }));
    const hash = init.value[0];
    const aquariusPool = Buffer.from(hash).toString("hex");
    const soroTx = await deposit(code, token, "", "soroswap", 0);
    const aquaTx = await deposit(code, token, aquariusPool, "aquarius", 0);
    pools[code] = { aquariusPool, aquariusFeeBps: FEE_BPS, soroswapPair: await view("router_pair_for", () => soro.router_pair_for({ token_a: a, token_b: b })) };
    txs[`pool_soroswap_${code}`] = soroTx!;
    txs[`pool_aquarius_${code}`] = aquaTx!;
    console.log(`${code}: created both pools`);
    continue;
  }
  for (const state of await readPools(net, aquarius, pools[code], usdc, token)) {
    const now = Number(state.reserveIn) / Number(state.reserveOut);
    if (Math.abs(now / price - 1) * 1e4 < DRIFT_BPS) {
      await deposit(code, token, pools[code]!.aquariusPool, state.venue, Number(state.reserveIn) / 1e7);
      continue;
    }
    // Constant product: the reserves that match `price` keep the same product.
    const targetUsdc = Math.sqrt(Number(state.reserveIn) * Number(state.reserveOut) * price);
    const buy = targetUsdc > Number(state.reserveIn);
    const [tin, tout] = buy ? [usdc, token] : [token, usdc];
    const amount = BigInt(Math.round(buy ? targetUsdc - Number(state.reserveIn) : targetUsdc / price - Number(state.reserveOut)));
    if (state.venue === "soroswap") await mmSender.send("rebalance", () => soro.swap_exact_tokens_for_tokens({ amount_in: amount, amount_out_min: 0n, path: [tin, tout], to: mm.publicKey(), deadline: deadline() }));
    else await mmSender.send("rebalance", () => aqua.swap_chained({ user: mm.publicKey(), swaps_chain: [[sortTokens(tin, tout), Buffer.from(pools[code]!.aquariusPool, "hex"), tout]], token_in: tin, in_amount: amount, out_min: 0n }));
    await deposit(code, token, pools[code]!.aquariusPool, state.venue, targetUsdc / 1e7);
    console.log(`${code}: moved ${state.venue} from ${now.toFixed(5)} to ${price.toFixed(5)}`);
  }
}
const save = (extra: object) => {
  const d = JSON.parse(readFileSync(DEPLOY, "utf8")) as { router: { pools: object; txs: object } };
  Object.assign(d.router, { pools, ...extra, txs: { ...d.router.txs, ...txs } });
  writeFileSync(DEPLOY, JSON.stringify(d, null, 2) + "\n");
};
save({});

// ---- 2. a new user: test XLM and test USDC only, no EURC trustline
const user = Keypair.random();
if (!(await fetch(`https://friendbot.stellar.org?addr=${user.publicKey()}`)).ok) throw new Error("friendbot failed");
await buyUsdc(user, user.publicKey(), 1_500);
const sender = new TxSender({ server, passphrase: net.passphrase, keypair: user });
const router = routerClient(net, config.contracts.router, sender.clientOptions());
const eurc = tokens["EURC"]!;

async function swap(tokenIn: string, tokenOut: string, amountIn: bigint, minOut?: bigint) {
  const legs = splitRoute(await readPools(net, aquarius, pools["EURC"]!, tokenIn, tokenOut), amountIn);
  const quoted = legs.reduce((s, l) => s + l.amountOut, 0n);
  const args = { user: user.publicKey(), token_in: tokenIn, token_out: tokenOut, amount_in: amountIn, min_out: minOut ?? (quoted * 995n) / 1000n, legs: toContractLegs(legs, tokenIn, tokenOut, pools["EURC"]!), deadline: deadline(), allow_unchecked: false };
  const started = Date.now();
  const res = await sender.send("swap", () => router.swap(args));
  return { hash: res.hash, quoted, received: res.value, venues: legs.map((l) => l.venue), seconds: (Date.now() - started) / 1000 };
}
async function refused(label: string, code: number, run: () => Promise<unknown>) {
  try {
    await run();
  } catch (e) {
    if (e instanceof ContractCallError && e.code === code) return console.log(`refused as expected (${label}): ${e.message}`);
    throw e;
  }
  throw new Error(`${label}: the router accepted a swap it must refuse`);
}

const buy = await swap(usdc, eurc, unit(100));
console.log("buy", buy);
if (buy.received !== buy.quoted || buy.venues.length !== 2) throw new Error("buy did not match its quote or was not split");
txs.swap_buy = buy.hash;

// ---- 3. refusals. The second one buys 1,000 USDC on one 15,000 USDC pool: about 6% worse than the market.
await refused("minimum above the market", ErrorCode.RouterBelowMinimum, () => swap(usdc, eurc, unit(50), unit(1_000)));
await refused("price far from the oracle", ErrorCode.RouterBelowOracle, () =>
  sender.send("swap", () => router.swap({ user: user.publicKey(), token_in: usdc, token_out: eurc, amount_in: unit(1_000), min_out: 1n, legs: [{ tag: "Soroswap", values: [unit(1_000), [usdc, eurc]] }], deadline: deadline(), allow_unchecked: true })),
);

// ---- 4. sell back
const sell = await swap(eurc, usdc, buy.received);
console.log("sell", sell);
txs.swap_sell = sell.hash;
const held = await Promise.all([usdc, eurc].map(async (t) => view("balance", async () => (await contract.Client.from<{ balance(a: object): Promise<contract.AssembledTransaction<bigint>> }>({ contractId: t, rpcUrl: net.rpcUrl, networkPassphrase: net.passphrase })).balance({ id: config.contracts.router }))));
console.log("router holds", held);
if (held.some((h) => h !== 0n)) throw new Error("the router kept tokens");
save({ demo: { ran_at: new Date().toISOString(), user: user.publicKey(), usdc_in: "100", eurc_received: (Number(buy.received) / 1e7).toFixed(7), usdc_back: (Number(sell.received) / 1e7).toFixed(7) } });
