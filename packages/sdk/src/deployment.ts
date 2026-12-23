/** Testnet contracts, written by scripts/deploy-testnet.sh and scripts/deploy-router.sh. */
import testnet from "../../../deployments/testnet.json" with { type: "json" };
import { NETWORKS } from "./constants.js";

/** Where a token trades against test USDC. */
export interface RouterPool {
  /** Aquarius pool hash, hex. */
  aquariusPool: string;
  aquariusFeeBps: number;
  /** Soroswap pair contract. */
  soroswapPair: string;
}

export interface Deployment {
  rpcUrl: string;
  horizonUrl: string;
  passphrase: string;
  contracts: { usdc: string; testOracle: string; adapter: string; router: string };
  /** Venues and demo pools behind the swap router. Tokens and pools are keyed by asset code. */
  router: { soroswap: string; aquarius: string; issuer: string; tokens: Record<string, string>; pools: Record<string, RouterPool> };
  /** Circle's test USDC, `CODE:ISSUER`. */
  usdcAsset: string;
}

export const TESTNET: Deployment = {
  ...NETWORKS.testnet,
  contracts: {
    usdc: testnet.contracts.usdc,
    testOracle: testnet.contracts.test_oracle,
    adapter: testnet.contracts.oracle_adapter,
    router: testnet.contracts.swap_router,
  },
  router: testnet.router,
  usdcAsset: testnet.usdc_asset,
};
