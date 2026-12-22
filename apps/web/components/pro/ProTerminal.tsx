"use client";
import { useEffect } from "react";
import { useFeedStatus, useStats } from "@/hooks/usePro";
import { DASH, fmtNum, fmtPct, fmtUsdCompact } from "@/lib/format";
import type { ProMarket } from "@/lib/pro/markets";
import { MarketsPanel } from "./MarketsPanel";
import { OrderBookPanel } from "./OrderBookPanel";
import { ProChart } from "./ProChart";
import { ProTicket } from "./ProTicket";

const HOURS_PER_YEAR = 24 * 365;

function Stat({ label, title, cls, children }: { label: string; title?: string; cls?: string; children: React.ReactNode }) {
  return (
    <div className="stat">
      <span className="stat-label" title={title}>
        {label}
      </span>
      <span className={`stat-value num ${cls ?? ""}`}>{children}</span>
    </div>
  );
}

function Header({ market }: { market: ProMarket }) {
  const s = useStats(market.coin);
  const status = useFeedStatus();
  const dir = s ? (s.change >= 0 ? "up" : "down") : "";
  return (
    <div className="market-header panel">
      <div className="row" style={{ gap: 10, whiteSpace: "nowrap" }}>
        <span className="glyph lg" aria-hidden>
          {market.glyph}
        </span>
        <div className="col">
          <h1 style={{ fontWeight: 650, fontSize: 15, margin: 0 }}>{market.pair}</h1>
          <span className="faint" style={{ fontSize: 11 }}>
            {market.name} · trade.xyz on Hyperliquid
          </span>
        </div>
      </div>
      <div className="mh-price">
        <span className={`num ${dir}`} style={{ fontSize: 18, fontWeight: 650 }}>
          {s ? fmtNum(s.mark, market.dp) : <span className="skel" style={{ width: 90 }} />}
        </span>
        <span className="faint" style={{ fontSize: 11 }}>
          Mark price
        </span>
      </div>
      <div className="mh-stats">
        <Stat label="24h change" cls={dir}>
          {s ? fmtPct(s.change, 2, true) : DASH}
        </Stat>
        <Stat label="Oracle" title="The venue's reference price for the real asset">
          {s ? fmtNum(s.oracle, market.dp) : DASH}
        </Stat>
        <Stat label="24h volume">{s ? fmtUsdCompact(s.volume) : DASH}</Stat>
        <Stat label="Open interest">{s ? fmtUsdCompact(s.openInterest) : DASH}</Stat>
        <Stat label="Funding (APR)" title="Paid every hour between long and short traders">
          {s ? `${s.funding === 0 ? "" : s.funding > 0 ? "Longs pay " : "Shorts pay "}${fmtPct(Math.abs(s.funding) * HOURS_PER_YEAR)}` : DASH}
        </Stat>
        <Stat label="Feed">
          <span className={`tag${status === "offline" ? " warn" : ""}`}>{status === "live" ? "Live" : status === "offline" ? "Reconnecting" : "Connecting"}</span>
        </Stat>
      </div>
    </div>
  );
}

export function ProTerminal({ market }: { market: ProMarket }) {
  const stats = useStats(market.coin);
  const mark = stats?.mark;
  useEffect(() => {
    document.title = `${mark ? `${fmtNum(mark, market.dp)} ` : ""}${market.pair} · OrbitFX`;
  }, [mark, market]);
  return (
    <div className="terminal">
      <div className="t-header">
        <Header market={market} />
      </div>
      <div className="t-chart">
        <ProChart market={market} />
      </div>
      <div className="t-tape">
        <OrderBookPanel market={market} />
      </div>
      <div className="t-ticket">
        <ProTicket market={market} />
      </div>
      <div className="t-account">
        <MarketsPanel active={market.id} />
      </div>
    </div>
  );
}
