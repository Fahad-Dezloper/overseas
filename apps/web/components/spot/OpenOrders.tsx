"use client";
import { useState } from "react";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { assetOf, type Asset } from "@/lib/assets";
import { cancelOrder } from "@/lib/chain/stellar";
import { ordersEnabled } from "@/lib/config";
import { fmtAgo, fmtAmount, fmtNum, fmtUsd, NONE } from "@/lib/format";
import { fetchOffers } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { parseOffers } from "@/lib/trade/orders";
import { Empty, Skeleton } from "../ui/Feedback";
import { TokenLogo } from "../ui/TokenLogo";

export function useOpenOrders(address?: string) {
  const { id } = useNetwork();
  return useQuery(address ? `offers:${id}:${address}` : null, async () => parseOffers(id, await fetchOffers(id, address!)), { refreshMs: 15_000 });
}

export function OpenOrders({ asset }: { asset?: Asset }) {
  const { id: n } = useNetwork();
  const w = useWallet();
  const q = useOpenOrders(w.address);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = (q.data ?? []).filter((o) => all || !asset || o.assetId === asset.id);
  const others = asset && !all ? (q.data ?? []).length - rows.length : 0;

  return (
    <section className="panel" aria-labelledby="open-orders">
      <div className="panel-head">
        <h2 id="open-orders">Open orders</h2>
        {rows.length > 0 && <span className="count num">{rows.length}</span>}
        {(others > 0 || all) && asset && (
          <button className="link push" onClick={() => setAll((v) => !v)}>
            {all ? `Only ${asset.code}` : `Show ${others} on other assets`}
          </button>
        )}
      </div>
      {!w.address ? (
        <Empty title="Connect a wallet to see your orders" />
      ) : q.error && !q.data ? (
        <Empty title="Your orders could not be loaded" error onRetry={() => void q.refetch()}>
          {q.error.message}
        </Empty>
      ) : !q.data ? (
        <div className="stack pad">
          <Skeleton width="100%" height={20} />
          <Skeleton width="100%" height={20} />
        </div>
      ) : rows.length === 0 ? (
        <Empty title="No open orders">Limit orders you place will wait here.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Asset</th>
                <th>Side</th>
                <th className="right">Price</th>
                <th className="right">Left to fill</th>
                <th className="right hide-sm">Value</th>
                <th className="right hide-sm">Placed</th>
                <th>
                  <span className="sr-only">Cancel</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const a = assetOf(n, o.assetId)!;
                return (
                  <tr key={o.id}>
                    <td>
                      <span className="row">
                        <TokenLogo asset={a} size={22} badge={false} /> {a.code}
                      </span>
                    </td>
                    <td className={o.side === "buy" ? "up" : "down"}>{o.side === "buy" ? "Buy" : "Sell"}</td>
                    <td className="right num">{fmtNum(o.price, a.dp + 1)}</td>
                    <td className="right num">{fmtAmount(o.size)}</td>
                    <td className="right num hide-sm">{fmtUsd(o.size * o.price)}</td>
                    <td className="right muted hide-sm">{o.createdAt ? fmtAgo(o.createdAt) : NONE}</td>
                    <td className="right">
                      <button
                        className="btn sm"
                        disabled={busy !== null || !ordersEnabled(n)}
                        onClick={async () => {
                          setBusy(o.id);
                          await cancelOrder(n, a, o);
                          setBusy(null);
                          for (const k of [`offers:${n}`, `account:${n}`, `book:${n}`]) revalidate(k);
                        }}
                      >
                        {busy === o.id ? <span className="spinner" /> : "Cancel"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
