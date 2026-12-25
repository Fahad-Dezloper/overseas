/** Finds a wallet's recent Base orders from the gateway's events, so they show on any device. */
import { orderEvents, type RemoteNetwork } from "@overseas/sdk";
import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { formatUnits, isAddressEqual, toHex } from "viem";
import type { StoredOrder } from "./history";

/** About a day of ledgers. */
const LOOKBACK = 17_000;

interface OrderEvent {
  action: number;
  token: Uint8Array;
  usdc: bigint;
  amount: bigint;
  min_out: bigint;
}

export function readEvent(net: RemoteNetwork, owner: string, id: string, at: number, e: OrderEvent): StoredOrder | null {
  const asset = net.assets.find((a) => isAddressEqual(a.token, toHex(new Uint8Array(e.token))));
  if (!asset || (e.action !== 1 && e.action !== 2)) return null; // a plain return, or no longer listed
  const buy = e.action === 1;
  return {
    id, owner, network: net.id, assetId: asset.symbol, side: buy ? "buy" : "sell",
    amountIn: buy ? formatUnits(e.usdc, 7) : formatUnits(e.amount, asset.decimals),
    expected: formatUnits(e.min_out, buy ? asset.decimals : 6),
    createdAt: at,
  };
}

const searched = new Map<string, number>();

export async function findOrders(net: RemoteNetwork, owner: string): Promise<StoredOrder[]> {
  const server = new rpc.Server(net.stellar.rpcUrl);
  const latest = (await server.getLatestLedger()).sequence;
  const key = `${net.id}:${owner}`;
  const found: StoredOrder[] = [];
  for await (const { events } of orderEvents(server, { gateway: net.stellar.gateway!, owner, from: searched.get(key) ?? latest - LOOKBACK, to: latest })) {
    for (const e of events) {
      const order = readEvent(net, owner, e.txHash, Math.floor(Date.parse(e.ledgerClosedAt) / 1000), scValToNative(e.value) as OrderEvent);
      if (order) found.push(order);
    }
  }
  searched.set(key, latest);
  return found;
}
