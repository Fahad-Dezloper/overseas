"use client";
import { useState } from "react";
import type { Asset } from "@/lib/assets";
import { BaseOrders } from "../swap/BaseOrders";
import { Book, Trades } from "./Book";
import { OpenOrders } from "./OpenOrders";

type Tab = "book" | "trades" | "orders";
const LABEL: Record<Tab, string> = { book: "Order book", trades: "Recent trades", orders: "My orders" };

/** Everything under the chart, one tab at a time. Assets on Base trade in a pool, so they have no order book. */
export function MarketPanel({ asset, address, onPrice }: { asset: Asset; address?: string; onPrice: (p: string) => void }) {
  const tabs: Tab[] = asset.route === "stellar" ? ["book", "trades", "orders"] : ["orders"];
  const [tab, setTab] = useState<Tab>(tabs[0]!);
  return (
    <section className="market-panel" aria-label="Market">
      <div className="market-tabs" role="group" aria-label="Show">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {LABEL[t]}
          </button>
        ))}
      </div>
      {tab === "book" && <Book asset={asset} onPrice={onPrice} />}
      {tab === "trades" && <Trades asset={asset} />}
      {tab === "orders" && (asset.route === "base" ? <BaseOrders address={address} asset={asset} /> : <OpenOrders asset={asset} />)}
      {tab === "orders" && asset.route === "stellar" && asset.base && <BaseOrders address={address} asset={asset} />}
    </section>
  );
}
