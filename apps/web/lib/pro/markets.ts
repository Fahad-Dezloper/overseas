/** trade.xyz markets on Hyperliquid shown on Pro. Prices are in USDC per contract, except USD/JPY in yen terms. */
export interface ProMarket {
  id: string;
  coin: string;
  pair: string;
  name: string;
  glyph: string;
  dp: number;
}

export const PRO_MARKETS: ProMarket[] = [
  { id: "GOLD", coin: "xyz:GOLD", pair: "XAU/USD", name: "Gold", glyph: "Au", dp: 1 },
  { id: "SILVER", coin: "xyz:SILVER", pair: "XAG/USD", name: "Silver", glyph: "Ag", dp: 3 },
  { id: "EUR", coin: "xyz:EUR", pair: "EUR/USD", name: "Euro", glyph: "€", dp: 5 },
  { id: "JPY", coin: "xyz:JPY", pair: "USD/JPY", name: "US dollar in yen", glyph: "¥", dp: 3 },
  { id: "GBP", coin: "xyz:GBP", pair: "GBP/USD", name: "British pound", glyph: "£", dp: 5 },
  { id: "PLATINUM", coin: "xyz:PLATINUM", pair: "XPT/USD", name: "Platinum", glyph: "Pt", dp: 2 },
  { id: "COPPER", coin: "xyz:COPPER", pair: "Copper", name: "Copper, per pound", glyph: "Cu", dp: 4 },
];

export const proMarket = (id: string) => PRO_MARKETS.find((m) => m.id === id.toUpperCase());
