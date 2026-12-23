"use client";
import { useState } from "react";
import { useBook, useTrades } from "@/hooks/useMarkets";
import type { Asset } from "@/lib/assets";
import { fmtNum, fmtPct, fmtTime, fmtUsd, fmtUsdCompact } from "@/lib/format";
import type { Level } from "@/lib/trade/book";
import { Empty, Skeleton } from "../ui/Feedback";

const DEPTH = 10;

function Rows({ levels, side, max, dp, onPrice }: { levels: Level[]; side: "bid" | "ask"; max: number; dp: number; onPrice: (p: string) => void }) {
  // The best price sits next to the spread.
  const rows = side === "ask" ? [...levels].reverse() : levels;
  return rows.map((l, i) => (
    <button key={i} className="book-row num" onClick={() => onPrice(l.price.toFixed(7).replace(/\.?0+$/, ""))} aria-label={`${side === "ask" ? "Sell" : "Buy"} order at ${fmtNum(l.price, dp)}, ${fmtUsd(l.price * l.size)}. Use this price`}>
      <span className={`book-bar ${side}`} style={{ transform: `scaleX(${Math.min(1, l.total / max)})` }} />
      <span className={side === "ask" ? "down" : "up"}>{fmtNum(l.price, dp)}</span>
      <span>{fmtUsdCompact(l.price * l.size)}</span>
      <span className="muted">{fmtUsdCompact(l.total)}</span>
    </button>
  ));
}

function Book({ asset, onPrice }: { asset: Asset; onPrice: (p: string) => void }) {
  const q = useBook(asset);
  if (!q.data) {
    if (q.error)
      return (
        <Empty title="The order book could not be loaded" error onRetry={() => void q.refetch()}>
          {q.error.message}
        </Empty>
      );
    return (
      <div className="stack pad" aria-label="Loading">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} width="100%" />
        ))}
      </div>
    );
  }
  const bids = q.data.bids.slice(0, DEPTH);
  const asks = q.data.asks.slice(0, DEPTH);
  if (!bids.length && !asks.length) return <Empty title="No orders right now">Place a limit order to be the first.</Empty>;
  const max = Math.max(bids.at(-1)?.total ?? 0, asks.at(-1)?.total ?? 0);
  // One extra decimal: neighbouring orders are often closer than the price shown elsewhere.
  const dp = asset.dp + 1;
  return (
    <div className="book">
      <div className="book-row head">
        <span>Price</span>
        <span>Value</span>
        <span>Total</span>
      </div>
      <div className="book-side asks">
        <Rows levels={asks} side="ask" max={max} dp={dp} onPrice={onPrice} />
        {!asks.length && <div className="help center pad">Nobody is selling</div>}
      </div>
      <div className="book-mid num">
        <strong>{q.data.mid !== null && fmtNum(q.data.mid, dp)}</strong>
        <span className="help">{q.data.spreadPct !== null ? `Gap ${fmtPct(Math.max(0, q.data.spreadPct), 3)}` : "One side only"}</span>
      </div>
      <div className="book-side">
        <Rows levels={bids} side="bid" max={max} dp={dp} onPrice={onPrice} />
        {!bids.length && <div className="help center pad">Nobody is buying</div>}
      </div>
      {q.error && <div className="help down center pad">{q.error.message}</div>}
    </div>
  );
}

function Trades({ asset }: { asset: Asset }) {
  const q = useTrades(asset);
  if (!q.data) {
    if (q.error)
      return (
        <Empty title="Trades could not be loaded" error onRetry={() => void q.refetch()}>
          {q.error.message}
        </Empty>
      );
    return (
      <div className="stack pad">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} width="100%" />
        ))}
      </div>
    );
  }
  if (!q.data.length) return <Empty title="No recent trades">Trades under one cent are not shown.</Empty>;
  const today = new Date().toDateString();
  return (
    <div className="book">
      <div className="book-row head">
        <span>Price</span>
        <span>Value</span>
        <span>Time</span>
      </div>
      {q.data.slice(0, 40).map((t) => {
        const d = new Date(t.time * 1000);
        return (
          <div key={t.id} className="book-row num">
            <span className={t.buy ? "up" : "down"}>{fmtNum(t.price, asset.dp + 1)}</span>
            <span>{fmtUsd(t.usd)}</span>
            <span className="muted">{d.toDateString() === today ? fmtTime(t.time) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          </div>
        );
      })}
    </div>
  );
}

export function BookPanel({ asset, onPrice }: { asset: Asset; onPrice: (p: string) => void }) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  return (
    <section className="panel book-panel" aria-label="Market">
      <div className="panel-head">
        <div className="tabs line" role="group" aria-label="Order book or trades">
          <button aria-pressed={tab === "book"} onClick={() => setTab("book")}>
            Order book
          </button>
          <button aria-pressed={tab === "trades"} onClick={() => setTab("trades")}>
            Recent trades
          </button>
        </div>
      </div>
      <div className="panel-scroll">{tab === "book" ? <Book asset={asset} onPrice={onPrice} /> : <Trades asset={asset} />}</div>
    </section>
  );
}
