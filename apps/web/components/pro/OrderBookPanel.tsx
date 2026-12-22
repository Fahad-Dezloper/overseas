"use client";
import type { BookLevel } from "@orbitfx/sdk";
import { useState } from "react";
import { useBook, useTrades } from "@/hooks/usePro";
import { fmtNum, fmtPct, fmtTime, fmtUsd } from "@/lib/format";
import type { ProMarket } from "@/lib/pro/markets";

const DEPTH = 9;

function Side({ levels, side, max, dp }: { levels: BookLevel[]; side: "bid" | "ask"; max: number; dp: number }) {
  let total = 0;
  const rows = levels.map((l) => ({ ...l, usd: l.px * l.sz, total: (total += l.px * l.sz) }));
  if (side === "ask") rows.reverse(); // best price sits next to the spread
  return (
    <div role="table" aria-label={side === "ask" ? "Sell orders" : "Buy orders"}>
      {rows.map((r) => (
        <div key={r.px} role="row" className="book-row num">
          <span className={`book-bar ${side}`} style={{ width: `${(r.total / max) * 100}%` }} aria-hidden />
          <span role="cell" className={side === "ask" ? "down" : "up"}>
            {fmtNum(r.px, dp)}
          </span>
          <span role="cell">{fmtUsd(r.usd, 0)}</span>
          <span role="cell" className="muted">
            {fmtUsd(r.total, 0)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Book({ market }: { market: ProMarket }) {
  const book = useBook(market.coin);
  if (!book) return <div className="empty">Loading order book…</div>;
  const bids = book.bids.slice(0, DEPTH);
  const asks = book.asks.slice(0, DEPTH);
  if (!bids[0] || !asks[0]) return <div className="empty">The order book is empty right now.</div>;
  const depth = (ls: BookLevel[]) => ls.reduce((s, l) => s + l.px * l.sz, 0);
  const max = Math.max(depth(bids), depth(asks));
  const spread = asks[0].px - bids[0].px;
  return (
    <>
      <div className="book-row faint" style={{ fontSize: 11 }}>
        <span>Price</span>
        <span>Size</span>
        <span>Total</span>
      </div>
      <Side levels={asks} side="ask" max={max} dp={market.dp} />
      <div className="book-spread num">
        <span className="muted">Spread</span>
        <span>{fmtNum(spread, market.dp)}</span>
        <span className="muted">{fmtPct(spread / asks[0].px, 3)}</span>
      </div>
      <Side levels={bids} side="bid" max={max} dp={market.dp} />
    </>
  );
}

function Trades({ market }: { market: ProMarket }) {
  const rows = useTrades(market.coin);
  if (rows.length === 0) return <div className="empty">Waiting for trades…</div>;
  return (
    <table className="grid compact">
      <thead>
        <tr>
          <th>Time</th>
          <th className="right">Price</th>
          <th className="right">Size</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => (
          <tr key={t.id}>
            <td className="num muted">{fmtTime(t.ts)}</td>
            <td className={`right num ${t.buy ? "up" : "down"}`}>{fmtNum(t.px, market.dp)}</td>
            <td className="right num">{fmtUsd(t.px * t.sz, 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function OrderBookPanel({ market }: { market: ProMarket }) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  return (
    <div className="panel tape-panel">
      <div className="panel-head">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "book"} onClick={() => setTab("book")}>
            Order book
          </button>
          <button role="tab" aria-selected={tab === "trades"} onClick={() => setTab("trades")}>
            Trades
          </button>
        </div>
      </div>
      <div className="tape-body">{tab === "book" ? <Book market={market} /> : <Trades market={market} />}</div>
    </div>
  );
}
