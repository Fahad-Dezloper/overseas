/**
 * The Base route: which contracts and markets it uses on each network.
 * Addresses come from Circle's documentation, the token issuers, and our own deployment files.
 */
import type { Address } from "viem";
import sepolia from "../../../../deployments/base-sepolia.json" with { type: "json" };
import type { OracleSource } from "../markets.js";

export type NetworkId = "testnet" | "mainnet";

export interface RemoteAsset {
  symbol: string;
  name: string;
  token: Address;
  decimals: number;
  /** Uniswap V3 style pools against USDC. The best quote wins. */
  pools: Address[];
  /** Largest single buy in whole USDC. */
  maxBuy: number;
  /** A test token that stands in for the real asset. */
  demo: boolean;
  /** Independent USD price. Missing when no feed exists. */
  reference?: OracleSource;
}

export interface RemoteNetwork {
  id: NetworkId;
  stellar: {
    rpcUrl: string;
    passphrase: string;
    /** Circle's USDC. The testnet app also has its own test USDC, which cannot leave Stellar. */
    usdcAsset: string;
    messageTransmitter: string;
    forwarder: string;
    /** Null until deployed. */
    gateway: string | null;
    explorerTx: string;
  };
  base: {
    chainId: number;
    rpcUrl: string;
    usdc: Address;
    messageTransmitter: Address;
    router: Address | null;
    accountImplementation: Address | null;
    explorer: string;
  };
  /** Circle's attestation service. */
  attestations: string;
  assets: RemoteAsset[];
}

const fx = (symbol: string): OracleSource => ({ feed: "reflector-fx", symbol });

/** Listed on Base mainnet. Pools chosen for depth on 23 December 2026. */
const MAINNET_ASSETS: RemoteAsset[] = [
  {
    symbol: "PAXG", name: "Gold", token: "0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef", decimals: 18, maxBuy: 50_000, demo: false,
    pools: ["0x108c5c97155D35847c61683F1a254D9c0470A591", "0x57Db0333fD91E67ebE9B8B21919024f3a297cc2c"], reference: fx("XAU"),
  },
  {
    // Also traded on Stellar. The app compares both and uses the better one.
    symbol: "EURC", name: "Euro", token: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42", decimals: 6, maxBuy: 50_000, demo: false,
    pools: ["0x6eaec4f69c92bd16a4b018ceb6fe7a446a113598", "0xdc65a7a69e1d647b12e87de6c1c7a84db80c0703"], reference: fx("EUR"),
  },
  {
    symbol: "ZCHF", name: "Swiss franc", token: "0xD4dD9e2F021BB459D5A5f6c24C12fE09c5D45553", decimals: 18, maxBuy: 50_000, demo: false,
    pools: ["0x80891885537e20E240987385490017Fc03D9d7Ed"],
  },
  {
    symbol: "XSGD", name: "Singapore dollar", token: "0x0A4C9cb2778aB3302996A34BeFCF9a8Bc288C33b", decimals: 6, maxBuy: 50_000, demo: false,
    pools: ["0x08537Fb017485dAb8bdd9AF3fb7d9Cd56e98CB61"],
  },
  {
    symbol: "tGBP", name: "British pound", token: "0x27f6c8289550fCE67f6B50BeD1F519966aFE5287", decimals: 18, maxBuy: 5_000, demo: false,
    pools: ["0xe530b3f533193d00BA65D16F19FE227779fAb2fc"], reference: fx("GBP"),
  },
];

/** Test networks have no real tokens or depth, so each asset is a labelled stand-in with a small limit. */
const demoMarkets = sepolia.assets as Record<string, { token: string; pool: string }>;
const TESTNET_ASSETS: RemoteAsset[] = MAINNET_ASSETS.flatMap((a) => {
  const d = demoMarkets[a.symbol];
  return d ? [{ ...a, token: d.token as Address, pools: [d.pool as Address], maxBuy: 100, demo: true }] : [];
});

export const REMOTE: Record<NetworkId, RemoteNetwork> = {
  testnet: {
    id: "testnet",
    stellar: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      passphrase: "Test SDF Network ; September 2015",
      usdcAsset: "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      messageTransmitter: "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
      forwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
      gateway: sepolia.gateway,
      explorerTx: "https://stellar.expert/explorer/testnet/tx/",
    },
    base: {
      chainId: 84532,
      rpcUrl: "https://sepolia.base.org",
      usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      messageTransmitter: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
      router: sepolia.router as Address | null,
      accountImplementation: sepolia.accountImplementation as Address | null,
      explorer: "https://sepolia.basescan.org",
    },
    attestations: "https://iris-api-sandbox.circle.com",
    assets: TESTNET_ASSETS,
  },
  mainnet: {
    id: "mainnet",
    stellar: {
      rpcUrl: "https://mainnet.sorobanrpc.com",
      passphrase: "Public Global Stellar Network ; September 2015",
      usdcAsset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      messageTransmitter: "CACMENFFJPJMSDAJQLX4R7K3SFZIW2LJSE3R2UMLGSWHFHS353FVXAZV",
      forwarder: "CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T",
      gateway: null,
      explorerTx: "https://stellar.expert/explorer/public/tx/",
    },
    base: {
      chainId: 8453,
      rpcUrl: "https://mainnet.base.org",
      usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      messageTransmitter: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
      router: null,
      accountImplementation: null,
      explorer: "https://basescan.org",
    },
    attestations: "https://iris-api.circle.com",
    assets: MAINNET_ASSETS,
  },
};

export function remoteAsset(net: RemoteNetwork, symbol: string): RemoteAsset {
  const asset = net.assets.find((a) => a.symbol === symbol);
  if (!asset) throw new Error(`${symbol} is not available on ${net.id}`);
  return asset;
}
