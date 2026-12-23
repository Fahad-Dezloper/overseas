/** Finds a wallet's recent Base orders from the gateway's events, so they show on any device. */
import type { RemoteNetwork } from "@orbitfx/sdk";
import { nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { formatUnits, isAddressEqual, toHex } from "viem";
import type { StoredOrder } from "./history";

/** About a day of ledgers. One request covers at most 10,000. */
const LOOKBACK = 17_000;
const PAGE = 9_000;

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
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [net.stellar.gateway!], topics: [[xdr.ScVal.scvSymbol("order").toXDR("base64"), nativeToScVal(owner, { type: "address" }).toXDR("base64")]] },
  ];
  const found: StoredOrder[] = [];
  for (let from = searched.get(key) ?? latest - LOOKBACK; from <= latest; from += PAGE) {
    const { events } = await server.getEvents({ filters, startLedger: from, endLedger: Math.min(from + PAGE, latest + 1), limit: 100 });
    for (const e of events) {
      const order = readEvent(net, owner, e.txHash, Math.floor(Date.parse(e.ledgerClosedAt) / 1000), scValToNative(e.value) as OrderEvent);
      if (order) found.push(order);
    }
  }
  searched.set(key, latest);
  return found;
}
