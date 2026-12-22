/**
 * TESTNET demo of atomic arbitrage execution and "take delivery" (nothing here touches mainnet).
 *
 * Testnet has no real EURC/GOLD/CETES markets, so this creates clearly-labelled demo ones:
 *   - `orbitfx-demo-issuer` issues test EURC, GOLD and CETES (testnet-only assets, our issuer)
 *   - `orbitfx-demo-mm` quotes them against test USDC at prices from the relayed oracle, plus one
 *     deliberately mispriced XLM/EURC book (XLM 3% cheap) so a profitable loop exists
 * Then it scans for USDC loops, executes the best one as a single path payment whose minimum
 * receive is the principal, shows that an unprofitable size fails atomically, and converts USDC
 * into EURC, GOLD and CETES for the trader. Hashes are written to deployments/testnet.json.
 * Usage: pnpm --filter @orbitfx/keeper arb:demo
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { Asset, BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { oracleClient, PRICE_SCALE, scanLoops, sleep, TESTNET, view, type NamedAsset } from "@orbitfx/sdk";
import { executeLoop, takeDelivery } from "../src/arb/execute.js";
import { config } from "../src/lib/env.js";
import { loadKeypair } from "../src/lib/keys.js";
import { testnetAsset } from "../src/relayer/feeds.js";

const horizon = new Horizon.Server(config.testnet.horizonUrl);
const passphrase = config.testnet.passphrase;
const DEPLOY = new URL("../../../deployments/testnet.json", import.meta.url);

function identity(name: string): Keypair {
  try {
    return loadKeypair(name);
  } catch {
    execFileSync("stellar", ["keys", "generate", name, "--network", "testnet", "--fund"], { stdio: "ignore" });
    return loadKeypair(name);
  }
}

async function submit(signer: Keypair, ops: xdr.Operation[], label: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const account = await horizon.loadAccount(signer.publicKey());
      const b = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: passphrase }).setTimeout(60);
      ops.forEach((op) => b.addOperation(op));
      const tx = b.build();
      tx.sign(signer);
      const res = await horizon.submitTransaction(tx);
      console.log(`  ${label}: ${res.hash}`);
      return res.hash;
    } catch (e) {
      // The admin account is shared with the price relayer: retry sequence races.
      const codes = JSON.stringify((e as { response?: { data?: unknown } }).response?.data ?? String(e));
      if (attempt >= 4 || !codes.includes("tx_bad_seq")) throw new Error(`${label}: ${codes}`);
      await sleep(2000);
    }
  }
}

const usdcAsset = new Asset(TESTNET.usdcAsset.split(":")[0]!, TESTNET.usdcAsset.split(":")[1]!);
const admin = loadKeypair("orbitfx-admin");
const issuer = identity("orbitfx-demo-issuer");
const mm = identity("orbitfx-demo-mm");
const arb = identity("orbitfx-arb");
const trader = loadKeypair("orbitfx-trader");
const EURC = new Asset("EURC", issuer.publicKey());
const GOLD = new Asset("GOLD", issuer.publicKey());
const CETES = new Asset("CETES", issuer.publicKey());
const txs: Record<string, string> = {};

// ---- prices from the relayed testnet oracle (live Reflector mainnet rounds)
const oracle = oracleClient(config.testnet, config.contracts.testOracle);
const price = async (m: string) => Number((await view("lastprice", () => oracle.lastprice({ asset: testnetAsset(m) })))!.price) / Number(PRICE_SCALE);
const [eur, xau, mxn, xlm] = await Promise.all(["EUR", "XAU", "MXN", "XLM"].map(price)) as [number, number, number, number];
console.log(`oracle: EUR ${eur} XAU ${xau} MXN ${mxn} XLM ${xlm}`);

// ---- 1. demo books (once)
const mmAccount = await horizon.loadAccount(mm.publicKey());
const offers = await horizon.offers().forAccount(mm.publicKey()).call();
if (offers.records.length === 0) {
  console.log("creating labelled demo books");
  const has = (a: Asset) => mmAccount.balances.some((b) => "asset_code" in b && b.asset_code === a.getCode() && b.asset_issuer === a.getIssuer());
  const trust = [usdcAsset, EURC, GOLD, CETES].filter((a) => !has(a)).map((asset) => Operation.changeTrust({ asset }));
  if (trust.length) txs.mm_trustlines = await submit(mm, trust, "mm trustlines");
  txs.issue_demo_assets = await submit(
    issuer,
    [Operation.payment({ destination: mm.publicKey(), asset: EURC, amount: "100000" }), Operation.payment({ destination: mm.publicKey(), asset: GOLD, amount: "100" }), Operation.payment({ destination: mm.publicKey(), asset: CETES, amount: "1000000" })],
    "issue demo EURC/GOLD/CETES",
  );
  txs.fund_mm_usdc = await submit(admin, [Operation.payment({ destination: mm.publicKey(), asset: usdcAsset, amount: "50000" })], "fund mm with test USDC");
  const p = (n: number) => n.toFixed(7);
  const sell = (selling: Asset, buying: Asset, amount: number, priceInBuying: number) => Operation.manageSellOffer({ selling, buying, amount: p(amount), price: p(priceInBuying) });
  txs.demo_offers = await submit(
    mm,
    [
      sell(EURC, usdcAsset, 20_000, eur * 1.001), // ask EURC
      sell(usdcAsset, EURC, 20_000, 1 / (eur * 0.999)), // bid EURC
      sell(Asset.native(), usdcAsset, 2_000, xlm * 1.001), // ask XLM
      sell(usdcAsset, Asset.native(), 5_000, 1 / (xlm * 0.999)), // bid XLM
      sell(Asset.native(), EURC, 3_000, (xlm / eur) * 0.97), // MISPRICED on purpose: XLM 3% cheap in EURC
      sell(GOLD, usdcAsset, 50, xau * 1.002),
      sell(CETES, usdcAsset, 500_000, mxn * 1.002),
    ],
    "demo offers",
  );
}

// ---- 2. arbitrageur gets test USDC
const arbAccount = await horizon.loadAccount(arb.publicKey());
if (!arbAccount.balances.some((b) => "asset_code" in b && b.asset_code === "USDC")) {
  txs.arb_trustline = await submit(arb, [Operation.changeTrust({ asset: usdcAsset })], "arb USDC trustline");
  txs.fund_arb_usdc = await submit(admin, [Operation.payment({ destination: arb.publicKey(), asset: usdcAsset, amount: "2000" })], "fund arb with 2,000 test USDC");
}

// ---- 3. scan testnet loops and execute the best one
const usdc: NamedAsset = { code: "USDC", asset: usdcAsset, issuer: "orbitfx test" };
const pivots: NamedAsset[] = [
  { code: "XLM", asset: Asset.native(), issuer: "native" },
  { code: "EURC", asset: EURC, issuer: "orbitfx demo" },
];
const reports = await scanLoops(horizon, usdc, pivots, [10, 50, 100, 200, 300, 500, 1000, 2000]);
for (const r of reports) console.log(`  loop via ${r.pivot}: best ${r.best?.returnBps.toFixed(1)} bps at ${r.best?.size} (route USDC→${r.best?.path.join("→")}→USDC), max profitable size ${r.maxProfitableSize}`);
const best = reports.find((r) => r.best && r.best.profit > 0)?.best;
const result: Record<string, unknown> = {};
if (best) {
  const done = await executeLoop(horizon, passphrase, arb, usdcAsset, best.size, best.pathAssets);
  txs.arb_loop = done.hash;
  result.loop = { size: best.size, route: best.path, quotedProfit: best.profit, realisedProfit: done.received - done.sent };
  console.log(`  executed loop: sent ${done.sent} USDC, got back ${done.received.toFixed(7)} (profit ${(done.received - done.sent).toFixed(7)})`);
  // An oversized loop would lose money, so its minimum-receive check makes the whole payment fail.
  try {
    await executeLoop(horizon, passphrase, arb, usdcAsset, 1500, best.pathAssets);
    result.oversized = "unexpectedly filled";
  } catch (e) {
    const data = (e as { response?: { data?: { extras?: { result_codes?: unknown; hash?: string } } } }).response?.data?.extras;
    if (data?.hash) txs.arb_oversized_rejected = data.hash;
    result.oversized = data?.result_codes ?? String(e);
    console.log(`  oversized loop rejected atomically: ${JSON.stringify(result.oversized)}`);
  }
} else {
  console.log("  no profitable loop found");
}

// ---- 4. take delivery: trader converts USDC into the real assets
for (const [code, asset] of [["EURC", EURC], ["GOLD", GOLD], ["CETES", CETES]] as const) {
  const d = await takeDelivery(horizon, passphrase, trader, usdcAsset, 50, asset);
  txs[`deliver_${code}`] = d.hash;
  result[`deliver_${code}`] = { usdc: 50, received: d.received, quoted: d.quoted, route: d.route };
  console.log(`  take delivery: 50 USDC → ${d.received.toFixed(7)} ${code} via ${d.route.join("→")}`);
}

const deployment = JSON.parse(readFileSync(DEPLOY, "utf8"));
deployment.arb_demo = {
  ran_at: new Date().toISOString(),
  note: "Testnet-only demo books: EURC/GOLD/CETES issued by orbitfx-demo-issuer; XLM/EURC deliberately mispriced by 3%.",
  issuer: issuer.publicKey(),
  market_maker: mm.publicKey(),
  arbitrageur: arb.publicKey(),
  result,
  txs: { ...(deployment.arb_demo?.txs ?? {}), ...txs },
};
writeFileSync(DEPLOY, JSON.stringify(deployment, null, 2) + "\n");
console.log("written to deployments/testnet.json (arb_demo)");
