"use client";
/** Live progress of an order that crosses to Base. Shows only what `remote` reports. */
import Link from "next/link";
import { useEffect } from "react";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import type { Asset } from "@/lib/assets";
import { explorer } from "@/lib/config";
import { fmtAmount, shortAddr } from "@/lib/format";
import { remote, REMOTE_STAGES, type RemoteAccount, type RemoteOrder, type RemoteStage } from "@/lib/remote";
import { Check, Close, External } from "../ui/icons";
import { Note } from "../ui/Feedback";

const LIVE = new Set<RemoteOrder["state"]>(["active", "checking", "delayed", "refunding"]);

const LABELS: Record<RemoteOrder["side"], Record<RemoteStage, string>> = {
  buy: { signed: "Signed on Stellar", bridged: "Confirmed by Circle", swapped: "Bought on Base", done: "In your account on Base" },
  sell: { signed: "Signed on Stellar", bridged: "Confirmed by Circle", swapped: "Sold on Base", done: "USDC in your wallet" },
};

const HEADLINE: Record<RemoteOrder["state"], string> = {
  active: "Order in progress",
  checking: "Checking where this order is",
  delayed: "Taking longer than usual",
  done: "Order complete",
  refunding: "Not filled, money on its way back",
  refunded: "Not filled, money returned",
  failed: "Order not filled",
};

export function OrderProgress({ order, asset, onChange }: { order: RemoteOrder; asset: Asset; onChange?: (o: RemoteOrder) => void }) {
  const live = LIVE.has(order.state);
  const q = useQuery(live ? `remote:order:${order.network}:${order.id}` : null, () => remote.orderStatus(order.network, order.id), { refreshMs: 3_000 });
  useEffect(() => {
    if (q.data && q.data !== order) onChange?.(q.data);
  }, [q.data, order, onChange]);

  // Balances were last read when the order was signed. Read them again the moment it settles.
  const settled = !!q.data && !LIVE.has(q.data.state);
  useEffect(() => {
    if (!settled) return;
    const refresh = () => [`remote:holdings:${order.network}`, `account:${order.network}`].forEach(revalidate);
    refresh();
    const again = setTimeout(refresh, 3_000); // a public node can be a few seconds behind
    return () => clearTimeout(again);
  }, [settled, order.network]);

  const o = q.data ?? order;
  const stopped = o.state === "refunding" || o.state === "refunded" || o.state === "failed";
  const current = REMOTE_STAGES.findIndex((s) => !o.reached[s]);
  return (
    <section className="progress" aria-label="Order progress" aria-live="polite">
      <div className="row between">
        <strong>{HEADLINE[o.state]}</strong>
        <span className="help num">
          {o.side === "buy" ? "Buy" : "Sell"} {asset.code}
        </span>
      </div>
      <ol>
        {REMOTE_STAGES.map((s, i) => {
          const hit = o.reached[s];
          const state = hit ? "done" : i === current ? (stopped ? "failed" : "current") : "todo";
          return (
            <li key={s} data-state={state}>
              <span className="progress-dot">{state === "done" ? <Check size={12} /> : state === "failed" ? <Close size={12} /> : state === "current" ? <span className="spinner" /> : i + 1}</span>
              <span className="grow">{LABELS[o.side][s]}</span>
              {hit?.href && (
                <a className="link" href={hit.href} target="_blank" rel="noreferrer" aria-label={`View "${LABELS[o.side][s]}" in the explorer`}>
                  View <External size={11} />
                </a>
              )}
            </li>
          );
        })}
      </ol>
      {o.state === "checking" && q.error && <Note tone="warn">This order could not be checked just now. Trying again by itself.</Note>}
      {o.state === "done" && o.received && (
        <Note tone="good">
          You received {fmtAmount(Number(o.received))} {o.side === "buy" ? asset.code : "USDC"}.
        </Note>
      )}
      {o.state === "done" && o.side === "buy" && <WhereItIs order={o} code={asset.code} />}
      {o.state === "delayed" && <Note tone="warn">{o.message ?? "Your money is safe. The order continues by itself, and you can close this page."}</Note>}
      {o.state === "failed" && <Note tone="bad">{o.message ?? "Nothing was taken from your wallet."}</Note>}
      {(o.state === "refunding" || o.state === "refunded") && (
        <Note tone={o.state === "refunded" ? "info" : "warn"}>
          {o.message ?? "The price moved past your minimum, so nothing was bought."}{" "}
          {o.refund && `${fmtAmount(Number(o.refund.amount))} USDC ${o.state === "refunded" ? "is back in" : "is returning to"} your Stellar wallet. `}
          {o.refund?.href && (
            <a className="link" href={o.refund.href} target="_blank" rel="noreferrer">
              View refund <External size={11} />
            </a>
          )}
        </Note>
      )}
      {q.error && live && <Note tone="warn">The latest status could not be loaded. Your order is not affected.</Note>}
    </section>
  );
}

/** Answers "where is it, and who controls it?" after a purchase on Base. */
function WhereItIs({ order, code }: { order: RemoteOrder; code: string }) {
  const { address } = useWallet();
  const q = useQuery<RemoteAccount>(address ? `remote:account:${order.network}:${address}` : null, () => remote.account(order.network, address!));
  if (!address || !q.data) return null;
  return (
    <dl className="where">
      <div>
        <dt>Your {code} is in</dt>
        <dd>
          <a className="link" href={explorer.baseAddress(order.network, q.data.address)} target="_blank" rel="noreferrer">
            {shortAddr(q.data.address, 6)} on Base <External size={11} />
          </a>
        </dd>
      </div>
      <div>
        <dt>Controlled only by</dt>
        <dd>{shortAddr(address, 6)}, your Stellar wallet</dd>
      </div>
      <Link className="btn sm" href="/portfolio">
        See it in Portfolio
      </Link>
    </dl>
  );
}
