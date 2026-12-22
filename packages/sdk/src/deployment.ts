/** Live testnet deployment (written by scripts/deploy-testnet.sh). */
import testnet from "../../../deployments/testnet.json" with { type: "json" };
import { NETWORKS } from "./constants.js";

export interface Deployment {
  rpcUrl: string;
  horizonUrl: string;
  passphrase: string;
  contracts: { usdc: string; testOracle: string; adapter: string; exchange: string };
  /** Classic asset behind the test USDC contract, `CODE:ISSUER`. */
  usdcAsset: string;
  accounts: Record<string, string>;
  markets: string[];
  /** Scripted testnet market-activity accounts (bot traders and the bot LP). */
  bots: { identity: string; label: string; address: string }[];
  /** Account the API's testnet faucet pays test USDC from. */
  faucet: string;
}

export const TESTNET: Deployment = {
  rpcUrl: testnet.rpc,
  horizonUrl: NETWORKS.testnet.horizonUrl,
  passphrase: testnet.passphrase,
  contracts: {
    usdc: testnet.contracts.usdc,
    testOracle: testnet.contracts.test_oracle,
    adapter: testnet.contracts.oracle_adapter,
    exchange: testnet.contracts.exchange,
  },
  usdcAsset: testnet.usdc_asset,
  accounts: testnet.accounts,
  markets: testnet.markets,
  bots: testnet.bots,
  faucet: testnet.faucet,
};
