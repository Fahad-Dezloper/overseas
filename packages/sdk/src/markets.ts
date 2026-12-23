/** Independent prices from Reflector, the oracle most Stellar apps use. */
export type OracleSource =
  | { feed: "reflector-fx"; symbol: string } // currencies and gold in USD, 14 decimals, every 300 seconds
  | { feed: "reflector-dex"; contract: string }; // Stellar DEX price of a token in USDC, every 300 seconds

export const REFLECTOR_MAINNET = {
  fx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
  dex: "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M",
} as const;

/** Prices copied from mainnet to our testnet oracle, where the swap router checks trades against them. */
export const MARKETS: { id: string; primary: OracleSource }[] = [
  { id: "EUR", primary: { feed: "reflector-fx", symbol: "EUR" } },
  { id: "XAU", primary: { feed: "reflector-fx", symbol: "XAU" } },
];
