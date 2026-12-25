"use client";
import { useState } from "react";
import { useWallet } from "@/hooks/useWallet";
import { History } from "../portfolio/History";
import { HoldingsTable, useHoldings } from "../portfolio/HoldingsTable";
import { BaseOrders } from "../swap/BaseOrders";
import { Empty, Skeleton } from "../ui/Feedback";
import { useConnect } from "../wallet/useConnect";
import { OpenOrders } from "./OpenOrders";

const TABS = { balances: "Balances", open: "Open orders", base: "Orders on Base", history: "History" };
type Tab = keyof typeof TABS;

function Balances({ address }: { address: string }) {
  const { acc, stats, stellarRows, baseRows } = useHoldings(address);
  if (!acc.data)
    return acc.error ? (
      <Empty title="Balances could not be loaded" error onRetry={() => void acc.refetch()}>
        {acc.error.message}
      </Empty>
    ) : (
      <div className="stack pad">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} width="100%" height={32} />
        ))}
      </div>
    );
  if (!stellarRows.length && !baseRows.length) return <Empty title="No balances yet" />;
  return (
    <>
      {stellarRows.length > 0 && <HoldingsTable rows={stellarRows} stats={stats} chain="Stellar" />}
      {baseRows.length > 0 && <HoldingsTable rows={baseRows} stats={stats} chain="Base" />}
    </>
  );
}

/** The user's side of the market, under the chart. */
export function AccountPanel() {
  const w = useWallet();
  const connect = useConnect();
  const [tab, setTab] = useState<Tab>("balances");
  return (
    <section className="card account-panel" aria-label="Your account">
      <div className="card-tabs">
        <div className="tabs pills small" role="group" aria-label="Show">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
              {TABS[t]}
            </button>
          ))}
        </div>
      </div>
      {!w.address ? (
        <Empty title={tab === "balances" ? "Your balances will show here" : "Your orders will show here"}>
          <button className="btn" onClick={() => void connect()}>
            Connect wallet
          </button>
        </Empty>
      ) : (
        <>
          {tab === "balances" && <Balances address={w.address} />}
          {tab === "open" && <OpenOrders />}
          {tab === "base" && <BaseOrders address={w.address} />}
          {tab === "history" && <History address={w.address} />}
        </>
      )}
    </section>
  );
}
