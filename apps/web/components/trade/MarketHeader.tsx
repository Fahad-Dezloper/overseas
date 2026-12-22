"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDayCandles, useMarket, useMarkets, useTick } from "@/hooks/useVenue";
import { useNow } from "@/hooks/useNow";
import { dayStats } from "@/lib/derive";
import { DASH, toDisplay, fmtBpsPct, fmtDuration, fmtPct, fmtPrice, fmtUsdCompact } from "@/lib/format";
import { session } from "@/lib/hours";
import { MARKET_META, metaOf } from "@/lib/markets";
import { MarketGlyph } from "../ui/MarketGlyph";
import { ChevronDown } from "../ui/icons";

export function SessionBadge({ market }: { market: string }) {
  const now = useNow();
  const meta = metaOf(market);
  const m = useMarket(market);
  if (!now) return <span className="tag">…</span>;
  const s = session(meta.fxHours, now);
  const quoteStatus = m?.status;
  if (quoteStatus === "stale") return <span className="tag warn" title="The oracle price is older than the adapter allows; new orders wait for a fresh round">Oracle stale</span>;
  if (!s.open || quoteStatus === "closed")
    return (
      <span className="tag warn" title="FX and gold close Friday 21:00 UTC and reopen Sunday 21:00 UTC">
        Closed{s.changeAt ? ` · opens in ${fmtDuration(s.changeAt - now)}` : ""}
      </span>
    );
  if (!meta.fxHours) return <span className="tag" title="Trades around the clock">24/7</span>;
  return (
    <span className="tag" title="FX and gold close Friday 21:00 UTC and reopen Sunday 21:00 UTC">
      Open{s.changeAt && s.changeAt - now < 86_400 * 2 ? ` · closes in ${fmtDuration(s.changeAt - now)}` : ""}
    </span>
  );
}

function MarketRow({ id, active, onPick }: { id: string; active: boolean; onPick: () => void }) {
  const meta = metaOf(id);
  const tick = useTick(id);
  const day = useDayCandles(id);
  const stats = dayStats(id, day.data, tick?.price);
  return (
    <Link href={`/trade/${id}`} className="menu-item" aria-selected={active} onClick={onPick} role="option">
      <MarketGlyph market={id} />
      <div className="col grow">
        <span style={{ fontWeight: 600 }}>{meta.pair}</span>
        <span className="faint" style={{ fontSize: 11 }}>
          {meta.name} · {meta.maxLeverage}x
        </span>
      </div>
      <div className="col right num">
        <span>{tick ? fmtPrice(id, toDisplay(id, tick.price)) : DASH}</span>
        <span className={stats ? (stats.change >= 0 ? "up" : "down") : "faint"} style={{ fontSize: 11 }}>
          {stats ? fmtPct(stats.change, 2, true) : DASH}
        </span>
      </div>
    </Link>
  );
}

function MarketPicker({ market }: { market: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const meta = metaOf(market);
  useMarkets();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="market-picker" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="listbox">
        <MarketGlyph market={market} large />
        <div className="col" style={{ alignItems: "flex-start" }}>
          <span style={{ fontWeight: 650, fontSize: 15 }}>{meta.pair}</span>
          <span className="faint" style={{ fontSize: 11 }}>
            Perpetual · up to {meta.maxLeverage}x
          </span>
        </div>
        <ChevronDown />
      </button>
      {open && (
        <div className="popover" style={{ left: 0, top: 48, width: 300 }} role="listbox">
          {MARKET_META.map((m) => (
            <MarketRow key={m.id} id={m.id} active={m.id === market} onPick={() => setOpen(false)} />
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, cls, title }: { label: string; value: React.ReactNode; cls?: string; title?: string }) {
  return (
    <div className="stat">
      <span className="stat-label" title={title}>
        {label}
      </span>
      <span className={`stat-value num ${cls ?? ""}`}>{value}</span>
    </div>
  );
}

export function MarketHeader({ market }: { market: string }) {
  const m = useMarket(market);
  const tick = useTick(market);
  const day = useDayCandles(market);
  const stats = dayStats(market, day.data, tick?.price);
  const price = tick ? toDisplay(market, tick.price) : NaN;
  const oi = m ? { long: m.oiLong, short: m.oiShort } : null;
  const meta = metaOf(market);
  const funding = m?.fundingAprBps ?? 0;

  return (
    <div className="market-header panel">
      <MarketPicker market={market} />
      <div className="mh-price">
        <span className={`num ${stats ? (stats.change >= 0 ? "up" : "down") : ""}`} style={{ fontSize: 18, fontWeight: 650 }}>
          {tick ? fmtPrice(market, price) : <span className="skel" style={{ width: 90 }} />}
        </span>
        <span className="faint" style={{ fontSize: 11 }} title="Latest price from the venue's oracle feed">
          {m?.bid && m?.ask ? `${fmtPrice(market, toDisplay(market, m.bid))} / ${fmtPrice(market, toDisplay(market, m.ask))}` : "Oracle price"}
        </span>
      </div>
      <div className="mh-stats">
        <Stat label="24h change" value={stats ? fmtPct(stats.change, 2, true) : DASH} cls={stats ? (stats.change >= 0 ? "up" : "down") : ""} />
        <Stat label="24h high" value={stats ? fmtPrice(market, stats.high) : DASH} />
        <Stat label="24h low" value={stats ? fmtPrice(market, stats.low) : DASH} />
        <Stat
          label="Open interest (L / S)"
          title="Total notional of open long and short positions"
          value={
            oi ? (
              <>
                <span>{fmtUsdCompact(oi.long)}</span> <span className="faint">/</span> <span>{fmtUsdCompact(oi.short)}</span>
              </>
            ) : (
              DASH
            )
          }
        />
        <Stat
          label="Funding (APR)"
          title="Skew-based: the larger side pays the smaller side. Positive means longs pay."
          value={m ? `${funding > 0 ? "Longs pay " : funding < 0 ? "Shorts pay " : ""}${fmtBpsPct(Math.abs(funding))}` : DASH}
        />
        {m && m.borrowAprBps > 0 && <Stat label="Borrow (APR)" title="Paid by every position to the liquidity pool; scales with open-interest utilisation" value={fmtBpsPct(m.borrowAprBps, 2)} />}
        <Stat label="Max leverage" value={`${m?.maxLeverage ?? meta.maxLeverage}x`} />
        <div className="stat">
          <span className="stat-label">Session</span>
          <span className="stat-value">
            <SessionBadge market={market} />
          </span>
        </div>
      </div>
    </div>
  );
}
