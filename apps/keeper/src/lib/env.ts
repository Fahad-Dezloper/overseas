/** Runtime configuration: testnet deployment defaults, overridable through environment variables. */
import { NETWORKS, padIdFootprint, TESTNET } from "@orbitfx/sdk";
import { rpc, type Transaction } from "@stellar/stellar-sdk";

const env = (name: string, fallback: string) => process.env[name] || fallback;

export const config = {
  testnet: {
    rpcUrl: env("STELLAR_RPC_URL", TESTNET.rpcUrl),
    passphrase: env("STELLAR_NETWORK_PASSPHRASE", TESTNET.passphrase),
    horizonUrl: env("STELLAR_HORIZON_URL", TESTNET.horizonUrl),
  },
  /** Read-only: never used to submit transactions. */
  mainnet: {
    rpcUrl: env("MAINNET_RPC_URL", NETWORKS.mainnet.rpcUrl),
    passphrase: NETWORKS.mainnet.passphrase,
    horizonUrl: env("MAINNET_HORIZON_URL", NETWORKS.mainnet.horizonUrl),
  },
  contracts: {
    exchange: env("EXCHANGE_CONTRACT_ID", TESTNET.contracts.exchange),
    adapter: env("ORACLE_ADAPTER_CONTRACT_ID", TESTNET.contracts.adapter),
    testOracle: env("TEST_ORACLE_CONTRACT_ID", TESTNET.contracts.testOracle),
    router: env("SWAP_ROUTER_CONTRACT_ID", TESTNET.contracts.router),
    usdc: env("USDC_CONTRACT_ID", TESTNET.contracts.usdc),
  },
  usdcAsset: TESTNET.usdcAsset,
  identities: {
    relayer: env("RELAYER_IDENTITY", "orbitfx-admin"),
    keeper: env("KEEPER_IDENTITY", "orbitfx-keeper"),
  },
};

export const testnetServer = () => new rpc.Server(config.testnet.rpcUrl);

/** Send option for calls that create an order or position (see `padIdFootprint`). */
export const padIds = { adjust: (tx: Transaction) => padIdFootprint(tx, config.contracts.exchange) };
