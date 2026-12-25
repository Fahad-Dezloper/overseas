"use client";
/** Orders that cross to Base, newest first. The ones still moving are open; the rest open on click. */
import { useCallback, useState } from "react";
import { useQuery } from "@/hooks/useQuery";
import { assetOf, type Asset } from "@/lib/assets";
import { fmtAgo, fmtAmount } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { remote, type RemoteOrder } from "@/lib/remote";
import { Empty, Skeleton } from "../ui/Feedback";
import { ChevronDown } from "../ui/icons";
import { TokenLogo } from "../ui/TokenLogo";
import { OrderProgress } from "./OrderProgress";

const STATUS: Record<RemoteOrder["state"], { text: string; tone: string }> = {
  active: { text: "In progress", tone: "" },
  checking: { text: "Checking…", tone: "" },
  delayed: { text: "Delayed", tone: "warn-text" },
  done: { text: "Complete", tone: "up" },
  refunding: { text: "Refund on its way", tone: "warn-text" },
  refunded: { text: "Refunded", tone: "" },
  failed: { text: "Not filled", tone: "down" },
};
const moving = (o: RemoteOrder) => o.state === "active" || o.state === "checking" || o.state === "delayed" || o.state === "refunding";

export function BaseOrders({ address, asset }: { address?: string; asset?: Asset }) {
  const { id: n } = useNetwork();
  const { ready, reason } = remote.availability(n);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const q = useQuery<RemoteOrder[]>(ready && address ? `remote:orders:${n}:${address}` : null, () => remote.orders(n, address!), { refreshMs: 10_000 });
  /** An open row checks its order more often than the list does, so its news counts here too. */
  const [news, setNews] = useState<Record<string, RemoteOrder>>({});
  const keep = useCallback((o: RemoteOrder) => setNews((v) => (v[o.id] === o ? v : { ...v, [o.id]: o })), []);
  const rows = (q.data ?? []).map((o) => (moving(o) ? (news[o.id] ?? o) : o)).filter((o) => !asset || o.assetId === asset.id);
  return (
    <section className="panel" aria-labelledby="base-orders">
      <div className="panel-head">
        <h2 id="base-orders">Orders on Base</h2>
      </div>
      {!ready ? (
        <Empty title="Not open yet">{reason}</Empty>
      ) : !address ? (
        <Empty title="Connect a wallet to see your orders" />
      ) : !q.data ? (
        q.error ? (
          <Empty title="Your orders could not be loaded" error onRetry={() => void q.refetch()}>
            {q.error.message}
          </Empty>
        ) : (
          <div className="stack pad">
            <Skeleton width="100%" height={36} />
          </div>
        )
      ) : rows.length === 0 ? (
        <Empty title="No orders yet" />
      ) : (
        <ul className="history">
          {rows.map((o) => {
            const listed = assetOf(n, o.assetId);
            const a = listed && { ...listed, route: "base" as const };
            if (!a) return null;
            const shown = open[o.id] ?? moving(o);
            const s = STATUS[o.state];
            return (
              <li key={o.id} className="base-order">
                <button className="base-order-head" aria-expanded={shown} onClick={() => setOpen((v) => ({ ...v, [o.id]: !shown }))}>
                  <TokenLogo asset={a} size={32} />
                  <span className="grow">
                    <span className="strong block">
                      {o.side === "buy" ? "Buy" : "Sell"} {a.code}
                    </span>
                    <span className="help">{fmtAgo(o.createdAt)}</span>
                  </span>
                  <span className="right">
                    <span className={`block ${s.tone}`}>{s.text}</span>
                    <span className="help num">
                      {fmtAmount(Number(o.amountIn))} {o.side === "buy" ? "USDC" : a.code}
                    </span>
                  </span>
                  <ChevronDown size={14} />
                </button>
                {shown && <OrderProgress order={o} asset={a} onChange={keep} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
