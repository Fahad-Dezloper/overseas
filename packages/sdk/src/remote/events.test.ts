import { describe, expect, it } from "vitest";
import { orderEvents } from "./events.js";
import { REMOTE } from "./network.js";

const gateway = REMOTE.testnet.stellar.gateway!;

/** Answers like the real server: at most 10,000 ledgers and `limit` events per request, without saying that it stopped early. */
function server(ledgers: number[], latest: number) {
  const events = ledgers.map((ledger, i) => ({ ledger, txHash: `tx${i}`, id: i }));
  return {
    async getEvents(q: { startLedger?: number; endLedger?: number; cursor?: string; limit?: number }) {
      const after = q.cursor === undefined ? -1 : Number(q.cursor);
      const start = q.startLedger ?? events[after]!.ledger;
      const end = Math.min(q.endLedger ?? Infinity, start + 10_000, latest + 1);
      const page = events.filter((e) => e.id > after && e.ledger >= start && e.ledger < end).slice(0, q.limit);
      return { events: page, latestLedger: latest, cursor: String(page.at(-1)?.id ?? after) };
    },
  } as never;
}

async function collect(s: never, from: number, to: number) {
  const found: string[] = [];
  let through = 0;
  for await (const part of orderEvents(s, { gateway, from, to })) {
    found.push(...part.events.map((e) => e.txHash));
    through = part.through;
  }
  return { found, through };
}

describe("finding orders", () => {
  it("finds every order after an outage longer than one request can search", async () => {
    const { found, through } = await collect(server([1_005, 9_999, 10_000, 45_000, 60_999, 61_000], 61_000), 1_000, 61_000);
    expect(found).toEqual(["tx0", "tx1", "tx2", "tx3", "tx4", "tx5"]);
    expect(through).toBe(61_000);
  });

  it("reads all pages of a busy stretch, each order once", async () => {
    const busy = Array.from({ length: 450 }, (_, i) => 8_900 + i);
    const { found } = await collect(server(busy, 20_000), 1, 20_000);
    expect(found).toHaveLength(450);
    expect(new Set(found).size).toBe(450);
  });

  it("does not skip ledgers that a lagging server has not seen", async () => {
    expect((await collect(server([90], 95), 50, 100)).through).toBe(95);
  });
});
