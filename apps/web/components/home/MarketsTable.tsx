"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDayCandles, useMarket, useMarkets, useTick } from "@/hooks/useVenue";
import { dayStats } from "@/lib/derive";
import { DASH, fmtBpsPct, fmtPct, fmtPrice, fmtUsdCompact, toDisplay } from "@/lib/format";
import { MARKET_META, metaOf } from "@/lib/markets";
import { SessionBadge } from "../trade/MarketHeader";
import { MarketGlyph } from "../ui/MarketGlyph";

function Sparkline({ market, up }: { market: string; up: boolean | null }) {
  const day = useDayCandles(market);
  const tick = useTick(market);
  const since = Date.now() / 1000 - 86_400;
  const candles = (day.data ?? []).filter((c) => c.t + 3600 > since);
  // Same window as the 24h change: first open, hourly closes, latest price.
  const pts = candles.length ? [toDisplay(market, candles[0]!.o), ...candles.map((c) => toDisplay(market, c.c)), ...(tick ? [toDisplay(market, tick.price)] : [])] : [];
  if (pts.length < 2) return <span className="skel" style={{ width: 96, height: 24 }} />;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const w = 96;
  const h = 24;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * w).toFixed(1)},${(h - 2 - ((p - min) / (max - min || 1)) * (h - 4)).toFixed(1)}`).join("");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: "block" }}>
      <path d={d} fill="none" stroke={up === null ? "var(--text-3)" : up ? "var(--up)" : "var(--down)"} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Row({ id }: { id: string }) {
  const router = useRouter();
  const meta = metaOf(id);
  const m = useMarket(id);
  const tick = useTick(id);
  const day = useDayCandles(id);
  const stats = dayStats(id, day.data, tick?.price);
  const up = stats ? stats.change >= 0 : null;
  return (
    <tr onClick={() => router.push(`/trade/${id}`)} style={{ cursor: "pointer" }}>
      <td>
        <div className="row" style={{ gap: 10 }}>
          <MarketGlyph market={id} />
          <div className="col">
            <span style={{ fontWeight: 600 }}>{meta.pair}</span>
            <span className="faint" style={{ fontSize: 11 }}>
              {meta.name}
            </span>
          </div>
        </div>
      </td>
      <td className="right num" style={{ fontWeight: 550 }}>
        {tick ? fmtPrice(id, toDisplay(id, tick.price)) : <span className="skel" />}
      </td>
      <td className={`right num ${up === null ? "" : up ? "up" : "down"}`}>{stats ? fmtPct(stats.change, 2, true) : DASH}</td>
      <td className="hide-sm">
        <Sparkline market={id} up={up} />
      </td>
      <td className="right num hide-sm">{m ? fmtUsdCompact(m.oiLong + m.oiShort) : DASH}</td>
      <td className="right num hide-sm" title="Positive: longs pay shorts">
        {m ? fmtBpsPct(m.fundingAprBps, 2, true) : DASH}
      </td>
      <td className="right num">{m?.maxLeverage ?? meta.maxLeverage}x</td>
      <td className="hide-sm">
        <SessionBadge market={id} />
      </td>
      <td className="right">
        <Link href={`/trade/${id}`} className="btn sm" onClick={(e) => e.stopPropagation()}>
          Trade
        </Link>
      </td>
    </tr>
  );
}

export function MarketsTable() {
  useMarkets();
  return (
    <div className="panel">
      <div className="table-wrap">
        <table className="grid markets-table">
          <thead>
            <tr>
              <th>Market</th>
              <th className="right">Price</th>
              <th className="right">24h</th>
              <th className="hide-sm">24h chart</th>
              <th className="right hide-sm">Open interest</th>
              <th className="right hide-sm">Funding APR</th>
              <th className="right">Max lev.</th>
              <th className="hide-sm">Session</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {MARKET_META.map((m) => (
              <Row key={m.id} id={m.id} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
