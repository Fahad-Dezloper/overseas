/** Orders in progress, on disk. Losing this file loses no money: orders can be found again from the chain. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { OrderStatus } from "@overseas/sdk";

export interface Job {
  stellarTx: string;
  seenAt: number;
  status?: OrderStatus;
  /** Set when we decided not to deliver. */
  dropped?: string;
  mintTx?: string;
  failures: number;
  /** Do not touch before this time (ms). */
  notBefore: number;
  lastError?: string;
}

interface Data {
  /** Last Stellar ledger searched for orders. */
  ledger: number;
  jobs: Record<string, Job>;
}

const KEEP_MS = 7 * 24 * 3600_000;

export class Store {
  readonly data: Data;

  constructor(private readonly file: string) {
    this.data = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8"), revive) as Data) : { ledger: 0, jobs: {} };
  }

  add(stellarTx: string, now = Date.now()): boolean {
    if (this.data.jobs[stellarTx]) return false;
    this.data.jobs[stellarTx] = { stellarTx, seenAt: now, failures: 0, notBefore: 0 };
    return true;
  }

  /** Newest first: after a restart, someone waiting right now goes before yesterday's orders. */
  open(now = Date.now()): Job[] {
    return Object.values(this.data.jobs).filter((j) => !isClosed(j) && j.notBefore <= now).reverse();
  }

  /** Written to a temporary file first, so a crash never leaves half a file. */
  save(now = Date.now()): void {
    for (const [id, j] of Object.entries(this.data.jobs)) if (isClosed(j) && now - j.seenAt > KEEP_MS) delete this.data.jobs[id];
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, replace, 1));
    renameSync(`${this.file}.tmp`, this.file);
  }
}

export const isClosed = (j: Job) => j.status?.stage === "done" || j.dropped !== undefined;

const replace = (_k: string, v: unknown) => (typeof v === "bigint" ? { $big: v.toString() } : v);
const revive = (_k: string, v: unknown) => (typeof v === "object" && v !== null && "$big" in v ? BigInt((v as { $big: string }).$big) : v);
