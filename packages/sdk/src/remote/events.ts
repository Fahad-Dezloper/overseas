/** Orders placed through the gateway, read from Stellar's event history. */
import { nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";

/**
 * One request searches 10,000 ledgers (about 14 hours) and then answers as if there were nothing more, so
 * a longer search has to be cut into pieces.
 */
const WINDOW = 9_000;
const PAGE = 100;

export interface OrderEventsQuery {
  gateway: string;
  from: number;
  to: number;
  /** Only this wallet's orders. */
  owner?: string;
}

/**
 * Yields the orders of each stretch of ledgers in turn. `through` is the last ledger searched so far: a
 * caller that stops or fails midway can continue after it without missing an order.
 */
export async function* orderEvents(server: Pick<rpc.Server, "getEvents">, q: OrderEventsQuery): AsyncGenerator<{ events: rpc.Api.EventResponse[]; through: number }> {
  const owner = q.owner ? nativeToScVal(q.owner, { type: "address" }).toXDR("base64") : "*";
  const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [q.gateway], topics: [[xdr.ScVal.scvSymbol("order").toXDR("base64"), owner]] }];
  for (let from = q.from; from <= q.to; from += WINDOW) {
    const through = Math.min(from + WINDOW - 1, q.to);
    const events: rpc.Api.EventResponse[] = [];
    let page = await server.getEvents({ filters, startLedger: from, endLedger: through + 1, limit: PAGE });
    for (;;) {
      // Later pages have no end of their own and can run into the next stretch.
      events.push(...page.events.filter((e) => e.ledger <= through));
      const last = page.events.at(-1);
      if (!last || page.events.length < PAGE || last.ledger > through) break;
      page = await server.getEvents({ filters, cursor: page.cursor, limit: PAGE });
    }
    // Public servers are not all equally up to date. Do not count ledgers this one has not seen.
    const seen = Math.min(through, page.latestLedger);
    if (seen >= from) yield { events, through: seen };
    if (seen < through) return;
  }
}
