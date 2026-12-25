/**
 * Orders placed from this browser. Only a list of what to look up: the real state always comes from the
 * chains, and clearing this loses no money.
 */
import type { NetworkId } from "../config";
import type { Side } from "../trade/rules";
import type { RemoteOrder } from "./types";

export interface StoredOrder {
  id: string;
  owner: string;
  network: NetworkId;
  assetId: string;
  side: Side;
  amountIn: string;
  expected: string;
  createdAt: number;
  /** Last state shown, so finished orders need no lookup. */
  last?: RemoteOrder;
}

const KEEP = 100;
const key = (n: NetworkId) => `overseas.remote.${n}`;

export function loadOrders(network: NetworkId): StoredOrder[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(network)) ?? "[]");
    return Array.isArray(list) ? (list as StoredOrder[]) : [];
  } catch {
    return [];
  }
}

export function rememberOrder(order: StoredOrder): void {
  const rest = loadOrders(order.network).filter((o) => o.id !== order.id);
  const list = [order, ...rest].sort((a, b) => b.createdAt - a.createdAt).slice(0, KEEP);
  try {
    localStorage.setItem(key(order.network), JSON.stringify(list));
  } catch {
    // Storage is full or blocked. The order itself is unaffected.
  }
}
