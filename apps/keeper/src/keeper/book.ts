/**
 * The keeper's view of what needs work, rebuilt from exchange events: pending orders and open
 * positions. Events only tell the keeper which ids to look at; position details are re-read from
 * the contract (`dirty`) whenever an event changes them.
 */
import type { Exchange } from "@orbitfx/sdk";

export interface PendingOrder {
  id: bigint;
  market: string;
  createdAt: number;
}

export class Book {
  readonly orders = new Map<bigint, PendingOrder>();
  /** Open position ids, with the contract struct once loaded. */
  readonly positions = new Map<bigint, Exchange.Position | null>();
  /** Positions whose on-chain struct must be (re)loaded. */
  readonly dirty = new Set<bigint>();

  apply(e: Exchange.ContractEvent): void {
    switch (e.name) {
      case "OrderCreated":
        this.orders.set(e.data.order_id!, { id: e.data.order_id!, market: e.data.market, createdAt: Number(e.data.created_at) });
        break;
      case "OrderCancelled":
        this.orders.delete(e.data.order_id!);
        break;
      case "PositionOpened":
        this.orders.delete(e.data.order_id!);
        this.positions.set(e.data.position_id!, null);
        this.dirty.add(e.data.position_id!);
        break;
      case "CloseRequested":
      case "CloseCancelled":
      case "TriggersSet":
        if (this.positions.has(e.data.position_id!)) this.dirty.add(e.data.position_id!);
        break;
      case "PositionClosed":
        this.positions.delete(e.data.position_id!);
        this.dirty.delete(e.data.position_id!);
        break;
      default:
        break;
    }
  }

  /** The contract no longer has this id (filled or closed by someone else). */
  forgetOrder(id: bigint): void {
    this.orders.delete(id);
  }

  forgetPosition(id: bigint): void {
    this.positions.delete(id);
    this.dirty.delete(id);
  }
}
