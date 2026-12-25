"use client";
import { useState } from "react";
import { useDepth, useTape } from "@/hooks/useLive";
import { useNow } from "@/hooks/useNow";
import type { Asset } from "@/lib/assets";
import { fmtAmount, fmtNum, fmtPct, fmtTime, fmtUsd, fmtUsdCompact } from "@/lib/format";
import { groupLevels, type Level } from "@/lib/trade/book";
import { Empty, Skeleton } from "../ui/Feedback";
import { Price } from "../ui/Price";

const SHOWN = 24;
const VIEWS = { both: "Buyers and sellers", bid: "Buyers only", ask: "Sellers only" };
type View = keyof typeof VIEWS;
type Pick = (price: string) => void;

const Loading = () => (
  <div className="stack pad" aria-label="Loading">
    {Array.from({ length: 14 }, (_, i) => (
      <Skeleton key={i} width="100%" />
    ))}
  </div>
);

/** Best price first in the document; the sellers are drawn upwards from the middle. */
function Side({ rows, side, max, dp, onPrice }: { rows: Level[]; side: "bid" | "ask"; max: number; dp: number; onPrice: Pick }) {
  return (
    <div className={`book-side ${side}`}>
      {rows.map((l) => (
        <button key={l.price.toFixed(dp)} className="book-row num" onClick={() => onPrice(String(Number(l.price.toFixed(7))))} aria-label={`${side === "ask" ? "Sell" : "Buy"} order at ${fmtNum(l.price, dp)}, ${fmtUsd(l.price * l.size)}. Use this price`}>
          <span className="book-bar" style={{ transform: `scaleX(${Math.min(1, l.total / max)})` }} />
          <span className={side === "ask" ? "down" : "up"}>{fmtNum(l.price, dp)}</span>
          <span>{fmtAmount(l.size)}</span>
          <span>{fmtUsdCompact(l.total)}</span>
        </button>
      ))}
    </div>
  );
}

function Book({ asset, onPrice }: { asset: Asset; onPrice: Pick }) {
  const q = useDepth(asset);
  const [view, setView] = useState<View>("both");
  // One extra decimal: neighbouring orders are often closer than the price shown elsewhere.
  const finest = 10 ** -(asset.dp + 1);
  const [zoom, setZoom] = useState(1);
  if (!q.data)
    return q.error ? (
      <Empty title="The order book could not be loaded" error onRetry={() => void q.refetch()}>
        {q.error.message}
      </Empty>
    ) : (
      <Loading />
    );
  const step = finest * zoom;
  const dp = zoom >= 10 ? asset.dp : asset.dp + 1;
  const bids = groupLevels(q.data.bids, step, "bid").slice(0, SHOWN);
  const asks = groupLevels(q.data.asks, step, "ask").slice(0, SHOWN);
  const [buyers, sellers] = [bids.at(-1)?.total ?? 0, asks.at(-1)?.total ?? 0];
  const share = buyers + sellers > 0 ? Math.round((buyers / (buyers + sellers)) * 100) : 50;
  const max = Math.max(buyers, sellers);
  return (
    <>
      <div className="book-tools">
        <div className="tool-group" role="group" aria-label="Show">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} aria-pressed={v === view} aria-label={VIEWS[v]} onClick={() => setView(v)}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <rect x="1" y="2" width="14" height="5" rx="1" fill={v === "bid" ? "var(--up)" : "var(--down)"} />
                <rect x="1" y="9" width="14" height="5" rx="1" fill={v === "ask" ? "var(--down)" : "var(--up)"} />
              </svg>
            </button>
          ))}
        </div>
        <select className="num push" aria-label="Price step" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
          {[1, 5, 10, 50, 100].map((z) => (
            <option key={z} value={z}>
              {(finest * z).toFixed(asset.dp + 1).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}
            </option>
          ))}
        </select>
      </div>
      <div className="book-row head">
        <span>Price</span>
        <span>Size ({asset.code})</span>
        <span>Total</span>
      </div>
      <div className="book" data-view={view}>
        {view !== "bid" && <Side rows={asks} side="ask" max={max} dp={dp} onPrice={onPrice} />}
        <div className="book-mid">
          <Price value={q.data.mid} dp={asset.dp} />
          <span className="num muted">{q.data.spreadPct !== null && `Spread ${fmtPct(Math.max(0, q.data.spreadPct), 3)}`}</span>
        </div>
        {view !== "ask" && <Side rows={bids} side="bid" max={max} dp={dp} onPrice={onPrice} />}
      </div>
      <div className="book-share num" style={{ gridTemplateColumns: `minmax(48px, ${share}fr) minmax(48px, ${100 - share}fr)` }} aria-label={`${share}% buyers, ${100 - share}% sellers`}>
        <span>{share}%</span>
        <span>{100 - share}%</span>
      </div>
    </>
  );
}

function Trades({ asset }: { asset: Asset }) {
  const q = useTape(asset);
  const now = useNow();
  if (!q.data)
    return q.error ? (
      <Empty title="Trades could not be loaded" error onRetry={() => void q.refetch()}>
        {q.error.message}
      </Empty>
    ) : (
      <Loading />
    );
  if (!q.data.length) return <Empty title="No recent trades" />;
  const today = new Date().toDateString();
  return (
    <>
      <div className="book-row head">
        <span>Price</span>
        <span>Size ({asset.code})</span>
        <span>Time</span>
      </div>
      <div className="trades">
        {q.data.slice(0, 60).map((t) => {
          const d = new Date(t.time * 1000);
          return (
            <div key={t.id} className={`book-row num ${now && now - t.time < 12 ? (t.buy ? "new-buy" : "new-sell") : ""}`}>
              <span className={t.buy ? "up" : "down"}>{fmtNum(t.price, asset.dp + 1)}</span>
              <span>{fmtAmount(t.size)}</span>
              <span className="muted">{d.toDateString() === today ? fmtTime(t.time) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function BookPanel({ asset, onPrice }: { asset: Asset; onPrice: Pick }) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  return (
    <section className="card book-panel" aria-label="Order book and trades">
      <div className="card-tabs">
        <div className="tabs pills small" role="group" aria-label="Show">
          <button aria-pressed={tab === "book"} onClick={() => setTab("book")}>
            Book
          </button>
          <button aria-pressed={tab === "trades"} onClick={() => setTab("trades")}>
            Trades
          </button>
        </div>
      </div>
      {tab === "book" ? <Book asset={asset} onPrice={onPrice} /> : <Trades asset={asset} />}
    </section>
  );
}
