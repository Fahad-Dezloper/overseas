/**
 * Everything that can be bought or sold, per network. Assets are matched by code and issuer (Stellar)
 * or contract address (Base), never by ticker alone: copies of these tickers exist on both chains.
 */
import { REMOTE } from "@overseas/sdk";
import { DEMO_ISSUER, NETWORKS, type NetworkId } from "./config";

export type Category = "currency" | "gold" | "bond" | "cash" | "native";
export type RouteKind = "stellar" | "base";

export const CATEGORY_LABEL: Record<Category, string> = { currency: "Currencies", gold: "Gold", bond: "Government bonds", cash: "Dollars", native: "Network" };

export interface Asset {
  /** Unique per network, used in URLs. */
  id: string;
  /** Ticker shown on screen. */
  code: string;
  name: string;
  category: Category;
  logo: string;
  /** Where the asset is traded and held. An asset with both `stellar` and `base` trades on both, and this is its home. */
  route: RouteKind;
  /** Decimals used when showing its price in dollars. */
  dp: number;
  /** One plain sentence about what the holder owns. */
  about: string;
  /** Stellar route: the exact on-chain asset. No issuer means XLM. */
  stellar?: { code: string; issuer?: string };
  /** Base route: token contract on this network, and the mainnet pool its chart is read from. */
  base?: { address: string; decimals: number; pool: string };
  /** Kraken market of the same token, for its chart and live price. Orders are never priced from it. */
  kraken?: string;
  /** Chainlink price contract on Base mainnet, and how often it promises to update, in seconds. */
  feed?: { address: `0x${string}`; heartbeat: number };
  /** Largest order in USDC. Undefined on testnet demo assets. */
  limitUsdc?: number;
  /** Demo asset without value. */
  test?: boolean;
}

const ETHERFUSE = "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC";

const usdc = (n: NetworkId): Asset => ({
  id: "USDC", code: "USDC", name: n === "testnet" ? "US dollar, test" : "US dollar", category: "cash", logo: "/tokens/usdc.png", route: "stellar", dp: 2,
  about: n === "testnet" ? "Test dollars without value." : "Dollar token issued by Circle.", stellar: NETWORKS[n].usdc, test: n === "testnet",
});

const xlm: Asset = { id: "XLM", code: "XLM", name: "Stellar Lumens", category: "native", logo: "/tokens/xlm.png", route: "stellar", dp: 4, about: "Pays Stellar network fees.", kraken: "XLM/USD", stellar: { code: "XLM" } };

const BASE_ASSETS: Asset[] = [
  {
    id: "PAXG", code: "PAXG", name: "Gold", category: "gold", logo: "/tokens/paxg.png", route: "base", dp: 2, about: "One token is one troy ounce of gold held by Paxos.", kraken: "PAXG/USD", feed: { address: "0xd49c546D32D5472a7F7704EC183128512a1B2fcb", heartbeat: 86_400 }, limitUsdc: 50_000,
    base: { address: "0xe904AEA5E1b110c9174728fA2efFc8aeD19E98Ef", decimals: 18, pool: "0x108c5c97155d35847c61683f1a254d9c0470a591" },
  },
  {
    id: "ZCHF", code: "ZCHF", name: "Swiss franc", category: "currency", logo: "/tokens/zchf.png", route: "base", dp: 4, about: "Franc token from the Frankencoin protocol, backed by collateral on chain.", feed: { address: "0x3A1d6444fb6a402470098E23DaD0B7E86E14252F", heartbeat: 86_400 }, limitUsdc: 50_000,
    base: { address: "0xD4dD9e2F021BB459D5A5f6c24C12fE09c5D45553", decimals: 18, pool: "0x80891885537e20e240987385490017fc03d9d7ed" },
  },
  {
    id: "XSGD", code: "XSGD", name: "Singapore dollar", category: "currency", logo: "/tokens/xsgd.png", route: "base", dp: 4, about: "Singapore dollar token issued by StraitsX.", feed: { address: "0x81575495532fB311Efc5C993B612564274F0949b", heartbeat: 86_400 }, limitUsdc: 50_000,
    base: { address: "0x0A4C9cb2778aB3302996A34BeFCF9a8Bc288C33b", decimals: 6, pool: "0x08537fb017485dab8bdd9af3fb7d9cd56e98cb61" },
  },
  {
    id: "tGBP", code: "tGBP", name: "British pound", category: "currency", logo: "/tokens/tgbp.png", route: "base", dp: 4, about: "Tokenised pound.", feed: { address: "0xCceA6576904C118037695eB71195a5425E69Fa15", heartbeat: 86_400 }, limitUsdc: 5_000,
    base: { address: "0x27f6c8289550fCE67f6B50BeD1F519966aFE5287", decimals: 18, pool: "0xe530b3f533193d00ba65d16f19fe227779fab2fc" },
  },
];

/** Test tokens on Base Sepolia. Only the ones that are deployed are listed. */
const BASE_TEST_ASSETS: Asset[] = BASE_ASSETS.flatMap((a) => {
  const t = REMOTE.testnet.assets.find((x) => x.symbol === a.id);
  return t ? [{ ...a, limitUsdc: t.maxBuy, test: true, about: `Test version of ${a.code} on Base Sepolia. It has no value.`, base: { ...a.base!, address: t.token, decimals: t.decimals } }] : [];
});

const euroOnBase = REMOTE.testnet.assets.find((x) => x.symbol === "EURC");
const testEuro = euroOnBase && { address: euroOnBase.token, decimals: euroOnBase.decimals, pool: euroOnBase.pools[0]! };

const LISTS: Record<NetworkId, Asset[]> = {
  mainnet: [
    BASE_ASSETS[0]!,
    {
      id: "EURC", code: "EURC", name: "Euro", category: "currency", logo: "/tokens/eurc.png", route: "stellar", dp: 4, about: "Euro token issued by Circle.", kraken: "EURC/USD", feed: { address: "0x9867186e52d2F1C2c565CDA6E747101Fa56501e0", heartbeat: 3_600 }, limitUsdc: 25_000,
      stellar: { code: "EURC", issuer: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2" },
      base: { address: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42", decimals: 6, pool: "0x6eaec4f69c92bd16a4b018ceb6fe7a446a113598" },
    },
    ...BASE_ASSETS.slice(1),
    {
      id: "ZARZ", code: "ZARZ", name: "South African rand", category: "currency", logo: "/tokens/zarz.png", route: "stellar", dp: 5, about: "Rand token issued by Zeam.", feed: { address: "0x2ecc8A8B370fC6a217166b2782a35339bEBEe98B", heartbeat: 3_600 }, limitUsdc: 2_500,
      stellar: { code: "ZARZ", issuer: "GAROH4EV3WVVTRQKEY43GZK3XSRBEYETRVZ7SVG5LHWOAANSMCTJBB3U" },
    },
    { id: "USTRY", code: "USTRY", name: "US treasuries", category: "bond", logo: "/tokens/ustry.png", route: "stellar", dp: 4, about: "A bond token from Etherfuse that earns yield. It is not cash.", limitUsdc: 100_000, stellar: { code: "USTRY", issuer: ETHERFUSE } },
    { id: "CETES", code: "CETES", name: "Mexican treasuries", category: "bond", logo: "/tokens/cetes.png", route: "stellar", dp: 5, about: "A peso bond token from Etherfuse that earns yield. It is not cash.", limitUsdc: 100_000, stellar: { code: "CETES", issuer: ETHERFUSE } },
    { id: "TESOURO", code: "TESOURO", name: "Brazilian treasuries", category: "bond", logo: "/tokens/tesouro.png", route: "stellar", dp: 5, about: "A real bond token from Etherfuse that earns yield. It is not cash.", limitUsdc: 25_000, stellar: { code: "TESOURO", issuer: ETHERFUSE } },
  ],
  testnet: [
    { id: "GOLD", code: "GOLD", name: "Gold, test", category: "gold", logo: "/tokens/paxg.png", route: "stellar", dp: 2, about: "Demo gold issued by Overseas. It has no value.", stellar: { code: "GOLD", issuer: DEMO_ISSUER }, test: true },
    { id: "EURC", code: "EURC", name: "Euro, test", category: "currency", logo: "/tokens/eurc.png", route: "stellar", dp: 4, about: "Demo euro issued by Overseas. It has no value.", stellar: { code: "EURC", issuer: DEMO_ISSUER }, base: testEuro, test: true },
    { id: "CETES", code: "CETES", name: "Mexican treasuries, test", category: "bond", logo: "/tokens/cetes.png", route: "stellar", dp: 5, about: "Demo bond issued by Overseas. It has no value.", stellar: { code: "CETES", issuer: DEMO_ISSUER }, test: true },
    ...BASE_TEST_ASSETS,
  ],
};

/** Every chain where the asset can be traded, its home first. */
export const routesOf = (a: Asset): RouteKind[] => (a.route === "base" ? ["base"] : a.base ? ["stellar", "base"] : ["stellar"]);

/** Assets that trade against USDC. */
export const assetsOf = (n: NetworkId): Asset[] => LISTS[n];
/** The real asset behind a test one. Test networks have no market of their own, so its chart is shown instead. */
export const realAsset = (a: Asset): Asset => (a.test ? (LISTS.mainnet.find((x) => x.id === (a.id === "GOLD" ? "PAXG" : a.id)) ?? a) : a);
export const USDC: Record<NetworkId, Asset> = { testnet: usdc("testnet"), mainnet: usdc("mainnet") };
export const XLM = xlm;

export const assetOf = (n: NetworkId, id: string): Asset | undefined => (id === "USDC" ? USDC[n] : LISTS[n].find((a) => a.id.toLowerCase() === id.toLowerCase()));

/** The listed asset behind a Horizon balance or trade line, or undefined for anything else, including look-alikes. */
export function matchStellar(n: NetworkId, code: string | undefined, issuer: string | undefined): Asset | undefined {
  if (!code) return xlm;
  return [USDC[n], ...LISTS[n]].find((a) => a.stellar?.code === code && a.stellar.issuer === issuer);
}

/** Search by ticker, name or category. */
export function searchAssets(list: Asset[], query: string, category: Category | "all" = "all"): Asset[] {
  const q = query.trim().toLowerCase();
  return list.filter((a) => (category === "all" || a.category === category) && (!q || [a.code, a.name, CATEGORY_LABEL[a.category], a.route].some((s) => s.toLowerCase().includes(q))));
}
