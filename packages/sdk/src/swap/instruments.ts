/**
 * What can be swapped to and from Stellar USDC, and where each token lives on mainnet.
 * An instrument (gold, euro) can have several tokens on several chains; one token is worth one unit
 * of the instrument, so routes to different tokens can be compared on the amount received.
 */
import type { OracleSource } from "../markets.js";

export type ChainId = "stellar" | "ethereum" | "base" | "arbitrum" | "polygon" | "gnosis";

export const CHAIN_NAMES: Record<ChainId, string> = {
  stellar: "Stellar",
  ethereum: "Ethereum",
  base: "Base",
  arbitrum: "Arbitrum",
  polygon: "Polygon",
  gnosis: "Gnosis",
};

export interface SwapToken {
  symbol: string;
  chain: ChainId;
  decimals: number;
  /** Classic Stellar asset, quoted on the Stellar DEX. No issuer means native XLM. */
  stellar?: { code: string; issuer?: string };
  /** NEAR Intents (1Click) asset id. */
  near?: string;
  /** LI.FI chain id and token address. Addresses are checksummed: LI.FI rejects other casing. */
  lifi?: { chainId: number; address: string };
}

export interface Instrument {
  id: string;
  name: string;
  /** Unit shown next to amounts. */
  unit: string;
  /** Independent USD price used to sanity-check quotes. Tokens without one are not checked. */
  reference?: OracleSource;
  tokens: SwapToken[];
}

/** Stellar mainnet USDC as each router names it. */
export const SWAP_USDC: SwapToken = {
  symbol: "USDC",
  chain: "stellar",
  decimals: 7,
  stellar: { code: "USDC", issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" },
  near: "nep245:v2_1.omni.hot.tg:1100_111bzQBB65GxAPAVoxqmMcgYo5oS3txhqs1Uh1cgahKQUeTUq1TJu",
  lifi: { chainId: 1201081091099710, address: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75" },
};

const ETHERFUSE = "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC";
const fx = (symbol: string): OracleSource => ({ feed: "reflector-fx", symbol });

export const INSTRUMENTS: Instrument[] = [
  {
    id: "XAU", name: "Gold", unit: "oz", reference: fx("XAU"),
    tokens: [
      {
        symbol: "XAUT", chain: "ethereum", decimals: 6,
        near: "nep141:eth-0x68749665ff8d2d112fa859aa293f07a622782f38.omft.near",
        lifi: { chainId: 1, address: "0x68749665FF8D2d112Fa859AA293F07A622782F38" },
      },
    ],
  },
  {
    id: "EUR", name: "Euro", unit: "EUR", reference: fx("EUR"),
    tokens: [
      { symbol: "EURC", chain: "stellar", decimals: 7, stellar: { code: "EURC", issuer: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2" } },
      { symbol: "EURC", chain: "base", decimals: 6, lifi: { chainId: 8453, address: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42" } },
      { symbol: "EURe", chain: "gnosis", decimals: 18, near: "nep141:gnosis-0x420ca0f9b9b604ce0fd9c18ef134c705e5fa3430.omft.near" },
    ],
  },
  {
    id: "GBP", name: "British pound", unit: "GBP", reference: fx("GBP"),
    tokens: [{ symbol: "tGBP", chain: "base", decimals: 18, lifi: { chainId: 8453, address: "0x27f6c8289550fCE67f6B50BeD1F519966aFE5287" } }],
  },
  {
    id: "JPY", name: "Japanese yen", unit: "JPY", reference: fx("JPY"),
    tokens: [{ symbol: "JPYC", chain: "polygon", decimals: 18, lifi: { chainId: 137, address: "0xE7C3D8C9a439feDe00D2600032D5dB0Be71C3c29" } }],
  },
  {
    id: "MXN", name: "Mexican peso", unit: "MXN", reference: fx("MXN"),
    tokens: [{ symbol: "MXNB", chain: "arbitrum", decimals: 6, lifi: { chainId: 42161, address: "0xF197FFC28c23E0309B5559e7a166f2c6164C80aA" } }],
  },
  {
    id: "BRL", name: "Brazilian real", unit: "BRL", reference: fx("BRL"),
    tokens: [{ symbol: "BRZ", chain: "base", decimals: 18, lifi: { chainId: 8453, address: "0xE9185Ee218cae427aF7B9764A011bb89FeA761B4" } }],
  },
  { id: "CETES", name: "Mexican treasury bills", unit: "CETES", tokens: [{ symbol: "CETES", chain: "stellar", decimals: 7, stellar: { code: "CETES", issuer: ETHERFUSE } }] },
  { id: "USTRY", name: "US treasury bills", unit: "USTRY", tokens: [{ symbol: "USTRY", chain: "stellar", decimals: 7, stellar: { code: "USTRY", issuer: ETHERFUSE } }] },
  {
    id: "PYUSD", name: "PayPal USD", unit: "PYUSD",
    tokens: [{ symbol: "PYUSD", chain: "stellar", decimals: 7, stellar: { code: "PYUSD", issuer: "GDQE7IXJ4HUHV6RQHIUPRJSEZE4DRS5WY577O2FY6YQ5LVWZ7JZTU2V5" } }],
  },
  { id: "XLM", name: "Stellar Lumens", unit: "XLM", reference: { feed: "reflector-cex", symbol: "XLM" }, tokens: [{ symbol: "XLM", chain: "stellar", decimals: 7, stellar: { code: "XLM" } }] },
];

export const instrumentOf = (id: string): Instrument | undefined => INSTRUMENTS.find((i) => i.id === id);
