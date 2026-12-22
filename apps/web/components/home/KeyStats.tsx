"use client";
import { useMarkets } from "@/hooks/useVenue";
import { fmtUsdCompact } from "@/lib/format";
import { MARKET_META } from "@/lib/markets";
import { venue } from "@/lib/venue";

export function KeyStats() {
  const { data } = useMarkets();
  const oi = data?.reduce((s, m) => s + m.oiLong + m.oiShort, 0);
  const live = data?.filter((m) => m.status === "open").length;
  return (
    <div className="statgrid">
      <div className="stat">
        <span className="stat-label">Markets</span>
        <span className="stat-value num">
          {MARKET_META.length}
          <span className="faint" style={{ fontSize: 12, fontWeight: 500 }}>
            {live !== undefined ? ` · ${live} open now` : ""}
          </span>
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Open interest</span>
        <span className="stat-value num">{oi !== undefined ? fmtUsdCompact(oi) : <span className="skel" />}</span>
      </div>
      <div className="stat">
        <span className="stat-label">Max leverage</span>
        <span className="stat-value num">25x</span>
      </div>
      <div className="stat">
        <span className="stat-label">Margin</span>
        <span className="stat-value">USDC</span>
      </div>
      <div className="stat">
        <span className="stat-label">Settlement</span>
        <span className="stat-value">{venue.network}</span>
      </div>
    </div>
  );
}
