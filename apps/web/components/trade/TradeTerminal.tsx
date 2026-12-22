"use client";
import { useEffect } from "react";
import { useTick } from "@/hooks/useVenue";
import { fmtPrice, toDisplay } from "@/lib/format";
import { metaOf } from "@/lib/markets";
import { AccountPanel } from "./AccountPanel";
import { MarketHeader } from "./MarketHeader";
import { OrderTicket } from "./OrderTicket";
import { PriceChart } from "./PriceChart";
import { TapePanel } from "./TapePanel";

export function TradeTerminal({ market }: { market: string }) {
  const tick = useTick(market);
  const meta = metaOf(market);
  useEffect(() => {
    document.title = tick ? `${fmtPrice(market, toDisplay(market, tick.price))} ${meta.pair} · OrbitFX` : `${meta.pair} · OrbitFX`;
  }, [tick, market, meta.pair]);
  return (
    <div className="terminal">
      <div className="t-header">
        <MarketHeader market={market} />
      </div>
      <div className="t-chart">
        <PriceChart market={market} />
      </div>
      <div className="t-tape">
        <TapePanel market={market} />
      </div>
      <div className="t-ticket">
        <OrderTicket market={market} />
      </div>
      <div className="t-account">
        <AccountPanel />
      </div>
    </div>
  );
}
