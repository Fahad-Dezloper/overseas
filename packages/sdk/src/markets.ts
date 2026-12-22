/**
 * v1 market list. Rule: only assets that exist as live, traded tokens on Stellar AND have a live
 * Reflector price on mainnet (verified 2026-12-22 by reading the oracle contracts directly).
 * Every market is quoted as "asset priced in USD"; going long means the asset rises against USD.
 * The UI may show the conventional quote (e.g. USD/MXN) by inverting.
 */
export type OracleSource =
  | { feed: "reflector-fx"; symbol: string }        // fiat + gold, base USD, 14 decimals, 300s
  | { feed: "reflector-cex"; symbol: string }       // CEX aggregate, base USD, 300s
  | { feed: "reflector-dex"; contract: string };    // Stellar DEX price of a token, base USDC, 300s

export interface MarketConfig {
  id: string;                 // contract-side symbol, max 9 chars
  display: string;            // conventional quote for the UI
  primary: OracleSource;
  check?: OracleSource;       // second source; trade is refused if they disagree too much
  stellarToken?: { code: string; issuer: string; sac: string }; // the real token on Stellar
  maxLeverage: number;
  fxHours: boolean;           // closed during the weekend FX shutdown
}

export const REFLECTOR_MAINNET = {
  fx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
  cex: "CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN",
  dex: "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M",
} as const;

export const MARKETS: MarketConfig[] = [
  {
    id: "XLM", display: "XLM/USD",
    primary: { feed: "reflector-cex", symbol: "XLM" },
    maxLeverage: 10, fxHours: false,
  },
  {
    id: "EUR", display: "EUR/USD",
    primary: { feed: "reflector-fx", symbol: "EUR" },
    check: { feed: "reflector-dex", contract: "CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV" },
    stellarToken: { code: "EURC", issuer: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2", sac: "CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV" },
    maxLeverage: 25, fxHours: true,
  },
  {
    id: "XAU", display: "XAU/USD (gold)",
    primary: { feed: "reflector-fx", symbol: "XAU" },
    stellarToken: { code: "GOLD", issuer: "GBC5ZGK6MQU3XG5Y72SXPA7P5R5NHYT2475SNEJB2U3EQ6J56QLVGOLD", sac: "CAZJNGLR7KI3BLUY5L46OJFHZEP6ERAF6DXNENKCUCTH4AIXTJNYXVGC" },
    maxLeverage: 20, fxHours: true,
  },
  {
    id: "MXN", display: "USD/MXN",
    primary: { feed: "reflector-fx", symbol: "MXN" },
    stellarToken: { code: "CETES", issuer: "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC", sac: "CAL6ER2TI6CTRAY6BFXWNWA7WTYXUXTQCHUBCIBU5O6KM3HJFG6Z6VXV" },
    maxLeverage: 10, fxHours: true,
  },
  {
    id: "ARS", display: "USD/ARS",
    primary: { feed: "reflector-fx", symbol: "ARS" },
    check: { feed: "reflector-dex", contract: "CCD6H4LBTHAPY3NGEE6TLLRUSPJGX4K5XI2J6E4MUNDB5TNXEKC23H5B" },
    stellarToken: { code: "ARS", issuer: "GCYE7C77EB5AWAA25R5XMWNI2EDOKTTFTTPZKM2SR5DI4B4WFD52DARS", sac: "CCD6H4LBTHAPY3NGEE6TLLRUSPJGX4K5XI2J6E4MUNDB5TNXEKC23H5B" },
    maxLeverage: 3, fxHours: true,
  },
];
