import { NETWORKS as SDK_NETWORKS, TESTNET } from "@overseas/sdk";

/** Real-money orders. Off unless the build sets the flag; `lib/chain/wallet.ts` refuses to sign without it. */
export const MAINNET_ORDERS_ENABLED = process.env.NEXT_PUBLIC_MAINNET_ORDERS === "true";
/** Shows the choice between mainnet and testnet. Without it the app has one network, testnet. */
export const NETWORK_SWITCH = process.env.NEXT_PUBLIC_NETWORK_SWITCH === "true";
/** Stellar account that receives the trading fee on mainnet. Orders that owe a fee are refused without it. */
export const FEE_ACCOUNT = process.env.NEXT_PUBLIC_FEE_ACCOUNT || "";

export type NetworkId = "testnet" | "mainnet";

export interface NetworkConfig {
  id: NetworkId;
  label: string;
  rpcUrl: string;
  horizonUrl: string;
  passphrase: string;
  usdc: { code: string; issuer: string };
  /** Explorer for the chain where Base-route assets sit. */
  baseExplorer: string;
}

const [usdcCode, usdcIssuer] = TESTNET.usdcAsset.split(":") as [string, string];

export const NETWORKS: Record<NetworkId, NetworkConfig> = {
  testnet: {
    id: "testnet",
    label: "Testnet",
    rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || TESTNET.rpcUrl,
    horizonUrl: TESTNET.horizonUrl,
    passphrase: TESTNET.passphrase,
    usdc: { code: usdcCode, issuer: usdcIssuer },
    baseExplorer: "https://sepolia.basescan.org",
  },
  mainnet: {
    id: "mainnet",
    label: "Mainnet",
    rpcUrl: SDK_NETWORKS.mainnet.rpcUrl,
    horizonUrl: SDK_NETWORKS.mainnet.horizonUrl,
    passphrase: SDK_NETWORKS.mainnet.passphrase,
    usdc: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
    baseExplorer: "https://basescan.org",
  },
};

export const ordersEnabled = (n: NetworkId) => n === "testnet" || MAINNET_ORDERS_ENABLED;

const expert = (n: NetworkId) => `https://stellar.expert/explorer/${n === "mainnet" ? "public" : "testnet"}`;

export const explorer = {
  tx: (n: NetworkId, hash: string) => `${expert(n)}/tx/${hash}`,
  account: (n: NetworkId, addr: string) => `${expert(n)}/account/${addr}`,
  asset: (n: NetworkId, code: string, issuer: string) => `${expert(n)}/asset/${code}-${issuer}`,
  baseAddress: (n: NetworkId, addr: string) => `${NETWORKS[n].baseExplorer}/address/${addr}`,
  baseToken: (n: NetworkId, addr: string) => `${NETWORKS[n].baseExplorer}/token/${addr}`,
};

/** Issuer of the testnet demo assets (EURC, GOLD, CETES). They have no value. */
export const DEMO_ISSUER = "GCLKNS75BHZ7RH5XCSKMFFTPT4X2RRDU3MDCY7UEB5PPLLXCDTYXYBIF";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
