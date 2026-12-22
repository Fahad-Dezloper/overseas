/** Projects exchange events into the orders / positions / trades tables. Idempotent per event id. */
import type { Exchange, IndexedEvent } from "@orbitfx/sdk";
import type { Db } from "./db.js";

const s = (v: bigint | undefined) => (v ?? 0n).toString();
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

/** Returns false if the event was already stored. */
export function project(db: Db, ie: IndexedEvent): boolean {
  const inserted = db
    .prepare("INSERT OR IGNORE INTO events (id, ledger, closed_at, tx, name, data) VALUES (?, ?, ?, ?, ?, ?)")
    .run(ie.id, ie.ledger, ie.closedAt, ie.txHash, ie.event.name, json(ie.event.data));
  if (inserted.changes === 0) return false;
  apply(db, ie, ie.event);
  return true;
}

function apply(db: Db, ie: IndexedEvent, e: Exchange.ContractEvent): void {
  switch (e.name) {
    case "OrderCreated": {
      const d = e.data;
      db.prepare(
        `INSERT OR REPLACE INTO orders (id, trader, market, is_long, collateral, size, acceptable_price, created_at, tx, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      ).run(s(d.order_id), d.trader, d.market, d.is_long ? 1 : 0, s(d.collateral), s(d.size), s(d.acceptable_price), Number(d.created_at), ie.txHash);
      break;
    }
    case "OrderCancelled":
      db.prepare("UPDATE orders SET status = 'refunded', reason = ?, settled_at = ? WHERE id = ?").run(e.data.reason ?? 0, ie.closedAt, s(e.data.order_id));
      break;
    case "PositionOpened": {
      const d = e.data;
      db.prepare("UPDATE orders SET status = 'filled', position_id = ?, settled_at = ? WHERE id = ?").run(s(d.position_id), ie.closedAt, s(d.order_id));
      db.prepare(
        `INSERT OR REPLACE INTO positions (id, order_id, trader, market, is_long, size, collateral, entry_price, open_fee, opened_at, open_oracle_ts, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`,
      ).run(s(d.position_id), s(d.order_id), d.trader, d.market, d.is_long ? 1 : 0, s(d.size), s(d.collateral), s(d.entry_price), s(d.open_fee), ie.closedAt, Number(d.oracle_ts));
      trade(db, ie, "open", s(d.position_id), d.trader, d.market, !!d.is_long, s(d.size), s(d.entry_price), null, s(d.open_fee));
      break;
    }
    case "CloseRequested":
      db.prepare("UPDATE positions SET close_requested_at = ? WHERE id = ?").run(Number(e.data.requested_at), s(e.data.position_id));
      break;
    case "CloseCancelled":
      db.prepare("UPDATE positions SET close_requested_at = NULL WHERE id = ?").run(s(e.data.position_id));
      break;
    case "TriggersSet":
      db.prepare("UPDATE positions SET tp = ?, sl = ? WHERE id = ?").run(s(e.data.tp), s(e.data.sl), s(e.data.position_id));
      break;
    case "PositionClosed": {
      const d = e.data;
      db.prepare(
        `UPDATE positions SET status = 'closed', close_kind = ?, exit_price = ?, pnl = ?, fees = ?, payout = ?, closed_at = ?, close_oracle_ts = ?
         WHERE id = ?`,
      ).run(d.kind ?? 0, s(d.exit_price), s(d.pnl), s(d.fees), s(d.payout), ie.closedAt, Number(d.oracle_ts), s(d.position_id));
      const p = db.prepare("SELECT is_long, size FROM positions WHERE id = ?").get(s(d.position_id)) as { is_long: number; size: string } | undefined;
      trade(db, ie, CLOSE_KINDS[d.kind ?? 0] ?? "close", s(d.position_id), d.trader, d.market, p?.is_long === 1, p?.size ?? "0", s(d.exit_price), s(d.pnl), s(d.fees));
      break;
    }
    default:
      break;
  }
}

export const CLOSE_KINDS = ["close", "take_profit", "stop_loss", "liquidation"];

function trade(db: Db, ie: IndexedEvent, kind: string, positionId: string, trader: string, market: string, isLong: boolean, size: string, price: string, pnl: string | null, fees: string) {
  db.prepare(
    `INSERT OR IGNORE INTO trades (event_id, ts, tx, kind, position_id, trader, market, is_long, size, price, pnl, fees)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(ie.id, ie.closedAt, ie.txHash, kind, positionId, trader, market, isLong ? 1 : 0, size, price, pnl, fees);
}
