/**
 * Venue-neutral live stores: latest price per market, feed connection state and fills pushed
 * since page load. A venue's feed writes into these; components read them.
 */
import { DATA_SOURCE } from "./config";
import { createStore } from "./store";
import type { VenueFill } from "./venue/types";

export interface Tick {
  ts: number;
  /** USD per asset. */
  price: number;
}

export type FeedStatus = "mock" | "connecting" | "open" | "closed";

export const prices = createStore<Record<string, Tick>>({});
export const feedStatus = createStore<FeedStatus>(DATA_SOURCE === "mock" ? "mock" : "connecting");
export const liveFills = createStore<VenueFill[]>([]);

export function setTick(market: string, tick: Tick): void {
  const cur = prices.get()[market];
  if (cur && cur.ts >= tick.ts) return;
  prices.set((p) => ({ ...p, [market]: tick }));
}

export function pushFill(f: VenueFill): void {
  liveFills.set((list) => [f, ...list.filter((x) => x.id !== f.id)].slice(0, 100));
}
