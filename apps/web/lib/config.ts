import { TESTNET } from "@orbitfx/sdk";

const trimSlash = (s: string) => s.replace(/\/+$/, "");

export const API_URL = trimSlash(process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000");
export const DATA_SOURCE: "live" | "mock" = process.env.NEXT_PUBLIC_DATA_SOURCE === "mock" ? "mock" : "live";
export const WS_URL = API_URL.replace(/^http/, "ws") + "/ws";

export const NETWORK = {
  name: "testnet" as const,
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || TESTNET.rpcUrl,
  horizonUrl: TESTNET.horizonUrl,
  passphrase: TESTNET.passphrase,
  friendbot: "https://friendbot.stellar.org",
};

export const CONTRACTS = TESTNET.contracts;
export const USDC_ASSET = (() => {
  const [code, issuer] = TESTNET.usdcAsset.split(":");
  return { code: code!, issuer: issuer! };
})();

export const explorer = {
  tx: (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
  account: (addr: string) => `https://stellar.expert/explorer/testnet/account/${addr}`,
  contract: (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`,
};

/** Testnet market-activity accounts run by the keeper (labelled "bot" wherever they appear). */
export const BOT_ACCOUNTS = new Set<string>([
  "GCQ5UQ5PFF5OFSZI47RH2OFKIUULZ3O4CTEDWCXLRZMC33EP34EQTGTU",
  "GDRYV7IF4RFDS4TQEUZMMDQFEGVDPJO5S5I6X5M3FHCU7DMJYJVA67GZ",
  "GAG3IXDDIXX3OXAUUEKBN52Y54SWU2HFXCZW4WJ63TY6HGMEHSWPBAB7",
  "GCZAIVBRI3HBT6U3QUPNG3623GUOJK66VUGJLNKEHSIDEPQRWQCNSV4L",
  ...Object.values(TESTNET.accounts),
]);

/** Reflector publishes one round every 300 s; orders fill at the first round after they are placed. */
export const ROUND_SECONDS = 300;

/** Testnet-only demo assets used for the arbitrage and take-delivery demo (see deployments/testnet.json). */
export const DEMO_ISSUER = "GCLKNS75BHZ7RH5XCSKMFFTPT4X2RRDU3MDCY7UEB5PPLLXCDTYXYBIF";
