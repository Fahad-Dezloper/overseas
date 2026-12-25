"use client";
import { useLivePrice } from "@/hooks/useLive";
import { useCandles, useMarkets, useReferences } from "@/hooks/useMarkets";
import { useNow } from "@/hooks/useNow";
import { realAsset, type Asset } from "@/lib/assets";
import { fmtNum, fmtPct, fmtUsd, fmtUsdCompact, NONE } from "@/lib/format";
import { TIMEFRAMES } from "@/lib/horizon";
import { dayStats, trimWicks } from "@/lib/trade/book";
import { Skeleton } from "../ui/Feedback";
import { ChevronDown } from "../ui/icons";
import { Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";

/** Bars the last day is measured from: short enough that it starts at the right time. */
const QUARTER = TIMEFRAMES.find((t) => t.id === "15m")!;

function Stat({ label, tone = "", children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={`num ${tone}`}>{children}</dd>
    </div>
  );
}

/** The market, its live price and its last 24 hours. */
export function SpotHeader({ asset, onOpen }: { asset: Asset; onOpen: () => void }) {
  const real = realAsset(asset);
  const price = useLivePrice(asset);
  const bars = useCandles(asset, QUARTER).data?.rows;
  const pool = useMarkets().stats[real.id]?.volume;
  const reference = useReferences().data?.[real.id];
  const now = useNow();
  // Bars that do not reach back a whole day say nothing about the last 24 hours.
  const whole = bars?.[0] && now && bars[0].time <= now - 86_400;
  const day = whole ? dayStats(trimWicks(bars), now, QUARTER.sec) : null;
  const move = price !== null && day?.start ? price - day.start : null;
  const pct = move !== null ? (move / day!.start!) * 100 : null;
  const high = day?.high && price ? Math.max(day.high, price) : null;
  const low = day?.low && price ? Math.min(day.low, price) : null;
  // The chart of a token on Base can come from another exchange, so its volume is the one of the pools.
  const volume = real.route === "stellar" ? day?.volume : pool;
  const show = (v: number | null) => (v === null ? NONE : fmtNum(v, asset.dp));
  return (
    <header className="card spot-header">
      <button className="spot-pick" onClick={onOpen} aria-haspopup="dialog" aria-label={`${asset.name}. Change market`}>
        <TokenLogo asset={asset} size={32} />
        <h1>
          {asset.code}
          <span className="faint">/USDC</span>
        </h1>
        <ChevronDown size={16} />
      </button>
      <div className={`spot-price ${pct === null ? "" : pct < 0 ? "down" : "up"}`}>{price === null ? <Skeleton width={96} height={24} /> : <Price value={price} dp={asset.dp} />}</div>
      <dl className="spot-stats">
        <Stat label="24h change" tone={pct === null ? "" : pct < 0 ? "down" : "up"}>
          {move === null || pct === null ? NONE : `${move < 0 ? "-" : "+"}${fmtNum(Math.abs(move), asset.dp)} ${fmtPct(pct, 2, true)}`}
        </Stat>
        <Stat label="24h high">{show(high)}</Stat>
        <Stat label="24h low">{show(low)}</Stat>
        <Stat label="24h volume">{typeof volume === "number" ? fmtUsdCompact(volume) : NONE}</Stat>
        {reference && <Stat label="Chainlink">{fmtUsd(reference.price, asset.dp)}</Stat>}
      </dl>
    </header>
  );
}
