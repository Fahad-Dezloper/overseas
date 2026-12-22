/** Reading and decoding exchange events from Stellar RPC (`getEvents`). */
import type { rpc } from "@stellar/stellar-sdk";
import { Client as ExchangeClient, type ContractEvent } from "./generated/exchange/index.js";
import type { Network } from "./clients.js";

export interface IndexedEvent {
  /** RPC event id; unique and ordered. */
  id: string;
  ledger: number;
  /** Ledger close time, unix seconds. */
  closedAt: number;
  txHash: string;
  event: ContractEvent;
}

export interface EventPage {
  events: IndexedEvent[];
  /** Resume from here next time. */
  cursor: string;
  latestLedger: number;
  /** The page reached the chain head (RPC scans a bounded ledger range per request). */
  done: boolean;
}

/** Where to read from: a saved cursor, or a start ledger (clamped to the RPC retention window). */
export type EventFrom = { cursor: string } | { startLedger: number };

export class ExchangeEvents {
  private readonly decoder: ExchangeClient;

  constructor(
    private readonly server: rpc.Server,
    net: Network,
    private readonly contractId: string,
  ) {
    this.decoder = new ExchangeClient({ contractId, rpcUrl: net.rpcUrl, networkPassphrase: net.passphrase });
  }

  /** One page of events. Events the spec cannot decode are skipped. */
  async page(from: EventFrom, limit = 1000): Promise<EventPage> {
    const filters = [{ type: "contract" as const, contractIds: [this.contractId] }];
    const req = "cursor" in from ? { filters, cursor: from.cursor, limit } : { filters, startLedger: await this.clampStart(from.startLedger), limit };
    const res = await this.server.getEvents(req);
    const events = res.events.flatMap((e) => {
      const event = this.decoder.parseEvent(e.topic, e.value);
      return event ? [{ id: e.id, ledger: e.ledger, closedAt: Math.floor(Date.parse(e.ledgerClosedAt) / 1000), txHash: e.txHash, event }] : [];
    });
    return { events, cursor: res.cursor, latestLedger: res.latestLedger, done: res.events.length < limit && cursorLedger(res.cursor) >= res.latestLedger };
  }

  /** Read every page from `from` up to the chain head. */
  async drain(from: EventFrom, onPage: (page: EventPage) => void | Promise<void>): Promise<string> {
    let next = from;
    for (;;) {
      const page = await this.page(next);
      await onPage(page);
      if (page.done) return page.cursor;
      next = { cursor: page.cursor };
    }
  }

  private async clampStart(ledger: number): Promise<number> {
    const health = await this.server.getHealth();
    return Math.max(ledger, health.oldestLedger);
  }
}

/** Ledger sequence encoded in an RPC event cursor (TOID: ledger in the high 32 bits). */
export function cursorLedger(cursor: string): number {
  return Number(BigInt(cursor.split("-")[0] ?? "0") >> 32n);
}
