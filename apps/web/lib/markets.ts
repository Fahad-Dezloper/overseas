/**
 * Display metadata for each market. Contract prices are always "asset in USD" (14 decimals);
 * USD/MXN and USD/ARS are shown in their conventional quote by inverting, so going long MXN
 * means USD/MXN falls.
 */
export interface MarketMeta {
  id: string;
  /** Conventional pair, e.g. "USD/MXN". */
  pair: string;
  /** What a long position is long of. */
  asset: string;
  name: string;
  invert: boolean;
  dp: number;
  glyph: string;
  fxHours: boolean;
  maxLeverage: number;
  /** Real Stellar token you can take delivery of. */
  deliverable?: string;
}

export const MARKET_META: MarketMeta[] = [
  { id: "XAU", pair: "XAU/USD", asset: "XAU", name: "Gold", invert: false, dp: 2, glyph: "Au", fxHours: true, maxLeverage: 20, deliverable: "GOLD" },
  { id: "EUR", pair: "EUR/USD", asset: "EUR", name: "Euro", invert: false, dp: 5, glyph: "€", fxHours: true, maxLeverage: 25, deliverable: "EURC" },
  { id: "MXN", pair: "USD/MXN", asset: "MXN", name: "Mexican peso", invert: true, dp: 4, glyph: "MX$", fxHours: true, maxLeverage: 10, deliverable: "CETES" },
  { id: "ARS", pair: "USD/ARS", asset: "ARS", name: "Argentine peso", invert: true, dp: 2, glyph: "AR$", fxHours: true, maxLeverage: 3, deliverable: "ARS" },
  { id: "XLM", pair: "XLM/USD", asset: "XLM", name: "Stellar Lumens", invert: false, dp: 5, glyph: "✦", fxHours: false, maxLeverage: 10 },
];

export const DEFAULT_MARKET = "XAU";

export function metaOf(id: string): MarketMeta {
  const m = MARKET_META.find((x) => x.id === id.toUpperCase());
  if (!m) throw new Error(`unknown market ${id}`);
  return m;
}

export function isMarket(id: string): boolean {
  return MARKET_META.some((x) => x.id === id.toUpperCase());
}
