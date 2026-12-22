/** Pure keeper decisions: what to do with an order or position given the latest oracle data. */
import { health, type MarketParams, type MarketStateLike } from "@orbitfx/sdk";
import type { Exchange } from "@orbitfx/sdk";

export type Action =
  | { kind: "execute_open"; id: bigint }
  | { kind: "execute_close"; id: bigint }
  | { kind: "liquidate"; id: bigint }
  | { kind: "execute_trigger"; id: bigint };

/** An order or close request can fill once the oracle has a round newer than the request. */
export function fillable(requestedAt: number, lastRound: number | undefined): boolean {
  return lastRound !== undefined && lastRound > requestedAt;
}

export interface MarketView {
  params: MarketParams;
  /** Market state accrued to now (`market_state` view). */
  state: MarketStateLike;
  /** Latest valid adapter quote; undefined when stale or the market is closed. */
  quote?: { price: bigint; timestamp: number };
  /** Latest round in the oracle (even if the adapter refuses it). */
  lastRound?: number;
}

/** Liquidation first, then TP/SL, then a pending close request. */
export function positionAction(p: Exchange.Position, m: MarketView): Action | null {
  if (m.quote) {
    const { price, timestamp } = m.quote;
    if (health(p, m.state, m.params, price).liquidatable) return { kind: "liquidate", id: p.id };
    if (timestamp > Number(p.trigger_set_at) && triggered(p, price)) return { kind: "execute_trigger", id: p.id };
  }
  if (p.close_at > 0n && fillable(Number(p.close_at), m.lastRound)) return { kind: "execute_close", id: p.id };
  return null;
}

/** Same crossing rule as `liquidation::execute_trigger`. */
export function triggered(p: Pick<Exchange.Position, "is_long" | "tp" | "sl">, price: bigint): boolean {
  const tp = p.tp > 0n && (p.is_long ? price >= p.tp : price <= p.tp);
  const sl = p.sl > 0n && (p.is_long ? price <= p.sl : price >= p.sl);
  return tp || sl;
}
