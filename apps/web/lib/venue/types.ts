/**
 * Venue interface: everything the terminal needs from wherever trades are filled. The UI only talks
 * to this interface, so the Soroban exchange (fills at the next oracle round, USDC vault as
 * counterparty) can be swapped for another venue (e.g. an order book with instant fills) without
 * touching the design system, chart, ticket or tables.
 *
 * Units: prices are USD per asset (never inverted; the UI inverts USD/MXN-style pairs for display),
 * amounts are USDC as plain numbers, times are unix seconds.
 */
import type { ComponentType } from "react";

export type MarketStatus = "open" | "closed" | "stale" | "unavailable" | "disabled";

export interface VenueMarket {
  id: string;
  price: number | null;
  priceTs: number | null;
  /** Order-book venues: best bid / ask. */
  bid?: number;
  ask?: number;
  status: MarketStatus;
  maxLeverage: number;
  minCollateral: number;
  openFeeBps: number;
  closeFeeBps: number;
  maintenanceMarginBps: number;
  oiLong: number;
  oiShort: number;
  oiCapLong?: number;
  oiCapShort?: number;
  /** Annualised; positive means longs pay shorts. */
  fundingAprBps: number;
  /** Annualised cost of holding a position (0 if the venue has none). */
  borrowAprBps: number;
  /** Profit cap as bps of collateral, if the venue caps payouts. */
  maxProfitBps?: number;
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface PricePoint {
  ts: number;
  price: number;
}

export type CloseKind = "close" | "take_profit" | "stop_loss" | "liquidation";

export interface VenueFill {
  id: string;
  ts: number;
  market: string;
  isLong: boolean;
  kind: "open" | CloseKind;
  size: number;
  price: number;
  pnl?: number;
  trader?: string;
  /** Market-making / demo accounts, labelled in the UI. */
  isBot?: boolean;
  txUrl?: string;
}

export interface VenuePosition {
  id: string;
  market: string;
  isLong: boolean;
  size: number;
  collateral: number;
  entryPrice: number;
  markPrice: number | null;
  liqPrice: number | null;
  /** Unrealised PnL net of accrued fees. */
  pnl: number | null;
  accruedFees: number;
  tp: number | null;
  sl: number | null;
  openedAt: number;
  /** A close has been requested and is waiting to execute. */
  closePendingSince?: number;
}

export type OrderStatus = "pending" | "filled" | "refunded" | "cancelled";

export interface VenueOrder {
  id: string;
  market: string;
  isLong: boolean;
  size: number;
  collateral: number;
  acceptablePrice: number;
  createdAt: number;
  status: OrderStatus;
  /** Human reason for a refund / cancellation. */
  reason?: string;
  txUrl?: string;
  /** When the order is expected to fill (oracle-round venues). */
  fillsAt?: number;
  /** After this the trader may cancel. */
  cancellableAt?: number;
}

export interface VenueTrade {
  id: string;
  market: string;
  isLong: boolean;
  size: number;
  entryPrice: number;
  exitPrice: number | null;
  pnl: number | null;
  fees: number | null;
  payout: number | null;
  kind: CloseKind;
  openedAt: number;
  closedAt: number | null;
}

export interface VenueAccount {
  positions: VenuePosition[];
  orders: VenueOrder[];
  history: VenueTrade[];
}

export interface OpenPreview {
  size: number;
  openFee: number;
  /** Fixed fees on top of collateral (keeper / gas / trigger). */
  extraFees: number;
  netCollateral: number;
  leverage: number;
  liqPrice: number | null;
  maxPayout?: number;
}

export interface OpenRequest {
  market: string;
  isLong: boolean;
  collateral: number;
  leverage: number;
  /** Reference price the preview used (USD per asset). */
  refPrice: number;
  slippageBps: number;
  tp?: number;
  sl?: number;
}

export interface ExecutionModel {
  mode: "next-oracle-round" | "instant";
  /** Short label for the ticket header. */
  short: string;
  /** One-paragraph explanation shown under the ticket. */
  explain: string;
  /** Next time an order placed now would fill, if fills happen at discrete times. */
  nextFillAt?(now: number): number;
  /** Fixed per-order fee shown in the ticket (USDC). */
  orderFee?: number;
  /** Extra fee when TP/SL is attached. */
  triggerFee?: number;
}

export interface Venue {
  id: string;
  name: string;
  /** Where settlement happens, e.g. "Stellar testnet". */
  network: string;
  execution(): ExecutionModel;
  /** Start pushing prices / fills into lib/live stores (WebSocket etc.). */
  startFeed?(): void;

  markets(): Promise<VenueMarket[]>;
  candles(market: string, tf: string, limit: number): Promise<Candle[]>;
  rounds?(market: string, limit: number): Promise<PricePoint[]>;
  fills(market?: string, limit?: number): Promise<VenueFill[]>;
  account(address: string): Promise<VenueAccount>;

  previewOpen(m: VenueMarket, collateral: number, leverage: number, isLong: boolean, refPrice: number, withTriggers: boolean): OpenPreview | null;
  /** Return true when the order was accepted. */
  open(req: OpenRequest): Promise<boolean>;
  close(p: VenuePosition, slippageBps: number): Promise<boolean>;
  setTriggers(p: VenuePosition, tp: number | null, sl: number | null): Promise<boolean>;
  cancelOrder(o: VenueOrder): Promise<boolean>;
  cancelClose?(p: VenuePosition): Promise<boolean>;
  /** Earliest time a pending close may be cancelled. */
  closeCancellableAt?(p: VenuePosition): number | undefined;

  /** Optional onboarding shown in the ticket while the account can't trade yet. */
  Setup?: ComponentType<{ compact?: boolean }>;
  /** True when the connected account still needs onboarding. */
  needsSetup?(address: string): Promise<boolean>;
  /** Spendable margin for the account (USDC). */
  balance?(address: string): Promise<number | null>;
}
