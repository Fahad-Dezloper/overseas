/**
 * Indexer: exchange events → SQLite (cursor persisted with each page, so restarts resume exactly),
 * oracle rounds → `prices` (gaps since the last stored round are backfilled from the oracle's
 * history), and periodic vault snapshots for the APR estimate.
 */
import { ExchangeEvents, MARKETS, ORACLE_RESOLUTION, cursorLedger, exchangeClient, oracleClient, view, type IndexedEvent, type Oracle } from "@orbitfx/sdk";
import { rpc } from "@stellar/stellar-sdk";
import { config } from "./config.js";
import { getMeta, setMeta, tx, type Db } from "./db.js";
import { project } from "./projector.js";
import { readRounds } from "./rounds.js";

export interface PriceTick {
  market: string;
  ts: number;
  price: bigint;
}

export interface IndexerHooks {
  onPrice?(tick: PriceTick): void;
  onEvent?(e: IndexedEvent): void;
}

const VAULT_SNAPSHOT_SECONDS = 300;
const asset = (market: string): Oracle.Asset => ({ tag: "Other", values: [market] });

export class Indexer {
  readonly server = new rpc.Server(config.net.rpcUrl);
  private readonly events = new ExchangeEvents(this.server, config.net, config.contracts.exchange);
  private readonly oracle = oracleClient(config.net, config.contracts.testOracle);
  private readonly exchange = exchangeClient(config.net, config.contracts.exchange);
  private stopped = false;
  latestLedger = 0;
  lastError: string | undefined;

  constructor(
    private readonly db: Db,
    private readonly hooks: IndexerHooks = {},
  ) {}

  get cursorLedger(): number {
    const c = getMeta(this.db, "cursor");
    return c ? cursorLedger(c) : 0;
  }

  async syncEvents(): Promise<number> {
    const saved = getMeta(this.db, "cursor");
    let n = 0;
    await this.events.drain(saved ? { cursor: saved } : { startLedger: 0 }, (page) => {
      const fresh = tx(this.db, () => {
        const added = page.events.filter((e) => project(this.db, e));
        setMeta(this.db, "cursor", page.cursor);
        return added;
      });
      this.latestLedger = page.latestLedger;
      n += fresh.length;
      fresh.forEach((e) => this.hooks.onEvent?.(e));
    });
    return n;
  }

  /** Store every oracle round since the last stored one (at most `backfillRounds` back). */
  async syncPrices(): Promise<void> {
    const now = Math.floor(Date.now() / 1000 / ORACLE_RESOLUTION) * ORACLE_RESOLUTION;
    const insert = this.db.prepare("INSERT OR IGNORE INTO prices (market, ts, price) VALUES (?, ?, ?)");
    for (const { id } of MARKETS) {
      const stored = (this.db.prepare("SELECT MAX(ts) AS ts FROM prices WHERE market = ?").get(id) as { ts: number | null }).ts ?? 0;
      const from = Math.max(stored + ORACLE_RESOLUTION, now - config.backfillRounds * ORACLE_RESOLUTION);
      const wanted: number[] = [];
      for (let ts = Math.ceil(from / ORACLE_RESOLUTION) * ORACLE_RESOLUTION; ts <= now; ts += ORACLE_RESOLUTION) wanted.push(ts);
      // Rounds written off the 300s grid (heartbeats are aligned; only manual writes are not) are
      // still caught through `lastprice`.
      const last = await view("lastprice", () => this.oracle.lastprice({ asset: asset(id) }));
      const rounds = wanted.length ? await readRounds(this.server, config.contracts.testOracle, id, wanted) : [];
      if (last && Number(last.timestamp) > stored && !rounds.some((r) => r.ts === Number(last.timestamp))) rounds.push({ ts: Number(last.timestamp), price: last.price });
      const fresh = rounds.filter((r) => r.ts > stored).sort((a, b) => a.ts - b.ts);
      if (!fresh.length) continue;
      tx(this.db, () => fresh.forEach((r) => insert.run(id, r.ts, r.price.toString())));
      const latest = fresh.at(-1)!;
      this.hooks.onPrice?.({ market: id, ts: latest.ts, price: latest.price });
    }
  }

  async snapshotVault(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const last = (this.db.prepare("SELECT MAX(ts) AS ts FROM vault_snapshots").get() as { ts: number | null }).ts ?? 0;
    if (now - last < VAULT_SNAPSHOT_SECONDS) return;
    const v = await view("vault", () => this.exchange.vault());
    this.db.prepare("INSERT OR REPLACE INTO vault_snapshots (ts, nav, total_shares, assets) VALUES (?, ?, ?, ?)").run(now, v.nav.toString(), v.total_shares.toString(), v.assets.toString());
  }

  /** Events, prices and vault snapshots run as independent loops so one slow step never blocks another. */
  start(): void {
    this.every(config.pollMs, () => this.syncEvents());
    this.every(15_000, () => this.syncPrices());
    this.every(60_000, () => this.snapshotVault());
  }

  private every(ms: number, step: () => Promise<unknown>): void {
    const run = async () => {
      try {
        await step();
        this.lastError = undefined;
      } catch (e) {
        this.lastError = e instanceof Error ? e.message : String(e);
      }
      if (!this.stopped) setTimeout(run, ms);
    };
    void run();
  }

  stop(): void {
    this.stopped = true;
  }
}
