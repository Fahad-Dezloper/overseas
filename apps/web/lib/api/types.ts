/**
 * JSON shapes served by apps/api (REST + WebSocket). i128 amounts and prices arrive as decimal
 * strings in contract fixed-point units: prices 14 decimals (asset in USD), USDC 7 decimals.
 */
import type { Side, SwapQuote } from "@orbitfx/sdk";

export type Dec = string;

export interface ApiMarketConfig {
  borrow_rate: Dec;
  close_fee_bps: number;
  enabled: boolean;
  funding_factor: Dec;
  liquidation_fee_bps: number;
  maintenance_margin_bps: number;
  max_leverage: number;
  max_oi_long: Dec;
  max_oi_short: Dec;
  max_profit_bps: number;
  min_collateral: Dec;
  open_fee_bps: number;
}

export type QuoteStatus = "live" | "closed" | "stale" | "unavailable";

export interface ApiMarket {
  id: string;
  display: string;
  fxHours: boolean;
  stellarToken: { code: string; issuer: string; sac: string } | null;
  config: ApiMarketConfig;
  quote: { status: QuoteStatus; price?: Dec; ts?: number };
  openInterest: { long: Dec; short: Dec };
  utilizationBps: Dec;
  borrowAprBps: number;
  /** Positive: longs pay shorts. */
  fundingAprBps: number;
  lastFillPrice: Dec;
}

export interface ApiCandle {
  t: number;
  o: Dec;
  h: Dec;
  l: Dec;
  c: Dec;
  n: number;
}

export interface ApiCandles {
  market: string;
  tf: string;
  source: string;
  candles: ApiCandle[];
}

export interface ApiRounds {
  market: string;
  rounds: { ts: number; price: Dec }[];
}

export interface ApiPosition {
  borrow_index: Dec;
  close_acceptable: Dec;
  close_at: Dec;
  close_exec_fee: Dec;
  collateral: Dec;
  entry_price: Dec;
  funding_index: Dec;
  id: Dec;
  is_long: boolean;
  market: string;
  max_profit: Dec;
  opened_at: Dec;
  size: Dec;
  sl: Dec;
  tp: Dec;
  trader: string;
  trigger_fee: Dec;
  trigger_set_at: Dec;
  units: Dec;
}

export interface ApiHealth {
  borrow_fee: Dec;
  equity: Dec;
  funding_fee: Dec;
  liquidatable: boolean;
  maintenance: Dec;
  pnl: Dec;
  price: Dec;
}

export interface ApiOpenPosition {
  position: ApiPosition;
  health: ApiHealth | null;
  liquidationPrice: Dec;
}

export interface ApiClosedPosition {
  id: string;
  order_id: string | null;
  trader: string;
  market: string;
  is_long: number;
  size: Dec;
  collateral: Dec;
  entry_price: Dec;
  open_fee: Dec;
  opened_at: number;
  open_oracle_ts: number;
  status: "closed";
  tp: Dec;
  sl: Dec;
  close_requested_at: number | null;
  /** 0 close, 1 take profit, 2 stop loss, 3 liquidation. */
  close_kind: number | null;
  exit_price: Dec | null;
  pnl: Dec | null;
  fees: Dec | null;
  payout: Dec | null;
  closed_at: number | null;
  close_oracle_ts: number | null;
}

export interface ApiPositions {
  trader: string;
  open: ApiOpenPosition[];
  closed: ApiClosedPosition[];
}

export type OrderStatus = "pending" | "filled" | "refunded";

export interface ApiOrder {
  id: string;
  trader: string;
  market: string;
  is_long: number;
  collateral: Dec;
  size: Dec;
  acceptable_price: Dec;
  created_at: number;
  tx: string;
  status: OrderStatus;
  /** Refund reason: 1 slippage, 2 market closed, 3 paused, 4 limits, 5 cancelled. */
  reason: number | null;
  position_id: string | null;
  settled_at: number | null;
}

export interface ApiOrders {
  trader: string;
  orders: ApiOrder[];
}

export type TradeKind = "open" | "close" | "take_profit" | "stop_loss" | "liquidation";

export interface ApiTrade {
  event_id: string;
  ts: number;
  tx: string;
  kind: TradeKind;
  position_id: string;
  trader: string;
  market: string;
  is_long: number;
  size: Dec;
  price: Dec;
  pnl: Dec | null;
  fees: Dec | null;
}

export interface ApiVault {
  assets: Dec;
  nav: Dec;
  reserved: Dec;
  total_shares: Dec;
  trader_pnl: Dec;
  sharePrice: number;
  utilizationOfAssets: number;
  aprEstimate: number | null;
  aprWindowHours: number;
  trades24h: number;
  reconciliation?: {
    held: Dec;
    accounted: Dec;
    difference: Dec;
    balances: Record<string, Dec>;
  };
}

export interface ApiArbQuote {
  size: number;
  received: number;
  profit: number;
  returnBps: number;
  path: string[];
}

export interface ApiArbReport {
  pivot: string;
  maxProfitableSize: number;
  best: ApiArbQuote | null;
  quotes: ApiArbQuote[];
}

export interface ApiArb {
  scannedAt: string | null;
  network: "mainnet";
  reports: ApiArbReport[];
  error: string | null;
  note?: string;
}

export interface ApiHealthStatus {
  ok: boolean;
  network: string;
  contracts: Record<string, string>;
  indexer: { cursorLedger: number; latestLedger: number; lagLedgers: number | null; lastError: string | null };
  priceAgeSeconds: Record<string, number | null>;
  units: { priceDecimals: number; usdcDecimals: number };
}

export type WsMessage =
  | { type: "price"; market: string; ts: number; price: Dec }
  | { type: "trade"; event: "PositionOpened" | "PositionClosed"; ts: number; tx: string; data: Record<string, unknown> };

export interface Api {
  kind: "live" | "mock";
  health(): Promise<ApiHealthStatus>;
  markets(): Promise<ApiMarket[]>;
  prices(market: string, limit?: number): Promise<ApiRounds>;
  candles(market: string, tf: string, limit?: number): Promise<ApiCandles>;
  positions(address: string): Promise<ApiPositions>;
  orders(address: string): Promise<ApiOrders>;
  trades(market?: string, limit?: number): Promise<{ trades: ApiTrade[] }>;
  vault(): Promise<ApiVault>;
  arb(): Promise<ApiArb>;
  swapQuote(instrument: string, side: Side, amount: string): Promise<SwapQuote>;
}
