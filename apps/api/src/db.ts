/**
 * SQLite storage (Node's built-in `node:sqlite`). Token amounts and prices are i128 on-chain, so
 * they are stored as decimal TEXT and converted with BigInt.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { DatabaseSync } from "node:sqlite";

// Loaded through require so test tooling that does not know the `node:sqlite` builtin leaves it alone.
const { DatabaseSync: Database } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, ledger INTEGER NOT NULL, closed_at INTEGER NOT NULL, tx TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, trader TEXT NOT NULL, market TEXT NOT NULL, is_long INTEGER NOT NULL, collateral TEXT NOT NULL,
  size TEXT NOT NULL, acceptable_price TEXT NOT NULL, created_at INTEGER NOT NULL, tx TEXT NOT NULL,
  status TEXT NOT NULL, reason INTEGER, position_id TEXT, settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS orders_trader ON orders (trader, created_at);
CREATE TABLE IF NOT EXISTS positions (
  id TEXT PRIMARY KEY, order_id TEXT, trader TEXT NOT NULL, market TEXT NOT NULL, is_long INTEGER NOT NULL, size TEXT NOT NULL,
  collateral TEXT NOT NULL, entry_price TEXT NOT NULL, open_fee TEXT NOT NULL, opened_at INTEGER NOT NULL, open_oracle_ts INTEGER NOT NULL,
  status TEXT NOT NULL, tp TEXT NOT NULL DEFAULT '0', sl TEXT NOT NULL DEFAULT '0', close_requested_at INTEGER,
  close_kind INTEGER, exit_price TEXT, pnl TEXT, fees TEXT, payout TEXT, closed_at INTEGER, close_oracle_ts INTEGER
);
CREATE INDEX IF NOT EXISTS positions_trader ON positions (trader, opened_at);
CREATE TABLE IF NOT EXISTS trades (
  event_id TEXT PRIMARY KEY, ts INTEGER NOT NULL, tx TEXT NOT NULL, kind TEXT NOT NULL, position_id TEXT NOT NULL, trader TEXT NOT NULL,
  market TEXT NOT NULL, is_long INTEGER NOT NULL, size TEXT NOT NULL, price TEXT NOT NULL, pnl TEXT, fees TEXT
);
CREATE INDEX IF NOT EXISTS trades_ts ON trades (ts);
CREATE TABLE IF NOT EXISTS prices (market TEXT NOT NULL, ts INTEGER NOT NULL, price TEXT NOT NULL, PRIMARY KEY (market, ts));
CREATE TABLE IF NOT EXISTS vault_snapshots (ts INTEGER PRIMARY KEY, nav TEXT NOT NULL, total_shares TEXT NOT NULL, assets TEXT NOT NULL);
`;

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  return db;
}

export function getMeta(db: Db, k: string): string | undefined {
  const row = db.prepare("SELECT v FROM meta WHERE k = ?").get(k) as { v: string } | undefined;
  return row?.v;
}

export function setMeta(db: Db, k: string, v: string): void {
  db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").run(k, v);
}

/** Run `fn` in a transaction. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
