import { NETWORKS, TESTNET } from "@orbitfx/sdk";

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
  /** Read-only mainnet RPC, for the oracle price that swap quotes are checked against. */
  mainnetRpcUrl: env("MAINNET_RPC_URL", NETWORKS.mainnet.rpcUrl),
  /** Swap quotes (mainnet, read-only). Keys are optional and raise rate limits or lower fees. */
  swap: {
    lifiApiKey: env("LIFI_API_KEY", ""),
    near: {
      apiKey: env("NEAR_INTENTS_API_KEY", ""),
      // Public, well-known accounts that pass address validation on dry quotes. They never receive funds.
      stellarAddress: env("QUOTE_STELLAR_ADDRESS", "GAFK7XFZHMLSNV7OJTBO7BAIZA66X6QIBV5RMZZYXK4Q7ZSO52J5C3WQ"),
      evmAddress: env("QUOTE_EVM_ADDRESS", "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303"),
    },
  },
  /** Testnet faucet: test USDC per request, and the cooldown per address and per IP. */
  faucet: { identity: env("FAUCET_IDENTITY", "orbitfx-faucet"), amount: env("FAUCET_AMOUNT", "1000"), cooldownMs: Number(env("FAUCET_COOLDOWN_MS", "3600000")) },
};
