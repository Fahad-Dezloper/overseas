/**
 * Tops up a TESTNET identity with friendbot XLM: funds throwaway accounts (10,000 XLM each) and
 * merges them into the target. Soroban resource fees on testnet are high (a fill costs 15-60 XLM)
 * and the keeper also sponsors the bots' fees, so it needs this before long runs.
 * Usage: pnpm --filter @orbitfx/keeper topup [identity=orbitfx-keeper] [count=1]
 */
import { BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { config } from "../src/lib/env.js";
import { loadKeypair } from "../src/lib/keys.js";

const identity = process.argv[2] ?? config.identities.keeper;
const count = Number(process.argv[3] ?? 1);
const dest = loadKeypair(identity).publicKey();
const horizon = new Horizon.Server(config.testnet.horizonUrl);

for (let i = 1; i <= count; i++) {
  const tmp = Keypair.random();
  const funded = await fetch(`https://friendbot.stellar.org/?addr=${tmp.publicKey()}`);
  if (!funded.ok) throw new Error(`friendbot refused: ${funded.status} ${await funded.text()}`);
  const tx = new TransactionBuilder(await horizon.loadAccount(tmp.publicKey()), { fee: BASE_FEE, networkPassphrase: config.testnet.passphrase })
    .addOperation(Operation.accountMerge({ destination: dest }))
    .setTimeout(60)
    .build();
  tx.sign(tmp);
  const res = await horizon.submitTransaction(tx);
  console.log(`merged ~10,000 testnet XLM into ${identity} (${dest}) [${i}/${count}] tx ${res.hash}`);
}
const account = await horizon.loadAccount(dest);
console.log(`balance: ${account.balances.find((b) => b.asset_type === "native")?.balance} XLM`);
