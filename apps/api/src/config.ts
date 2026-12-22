import { TESTNET } from "@orbitfx/sdk";

const env = (name: string, fallback: string) => process.env[name] || fallback;

export const config = {
  port: Number(env("PORT", "4000")),
  dbPath: env("API_DB_PATH", new URL("../data/orbitfx.db", import.meta.url).pathname),
  net: { rpcUrl: env("STELLAR_RPC_URL", TESTNET.rpcUrl), passphrase: env("STELLAR_NETWORK_PASSPHRASE", TESTNET.passphrase) },
  contracts: {
    exchange: env("EXCHANGE_CONTRACT_ID", TESTNET.contracts.exchange),
    adapter: env("ORACLE_ADAPTER_CONTRACT_ID", TESTNET.contracts.adapter),
    testOracle: env("TEST_ORACLE_CONTRACT_ID", TESTNET.contracts.testOracle),
  },
  /** How often the indexer polls events and oracle rounds. */
  pollMs: Number(env("API_POLL_MS", "5000")),
  /** Oracle rounds to backfill per market on first start (288 = 24h). */
  backfillRounds: Number(env("API_BACKFILL_ROUNDS", "288")),
  /** How often `/arb` rescans mainnet (read-only Horizon path finding). */
  arbScanMs: Number(env("API_ARB_SCAN_MS", "300000")),
  /** Testnet faucet: test USDC per request, and the cooldown per address and per IP. */
  faucet: { identity: env("FAUCET_IDENTITY", "orbitfx-faucet"), amount: env("FAUCET_AMOUNT", "1000"), cooldownMs: Number(env("FAUCET_COOLDOWN_MS", "3600000")) },
};
