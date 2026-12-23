"use client";
import { useState } from "react";
import type { MarketOrder } from "@/hooks/useMarketOrder";
import type { Asset } from "@/lib/assets";
import { fmtAmount, fmtNum, fmtPct } from "@/lib/format";
import { useSlippage } from "@/lib/settings";
import { IMPACT_WARN_PCT, REFERENCE_WARN_PCT, type Side } from "@/lib/trade/rules";
import { ChevronDown, Swap } from "../ui/icons";

function Line({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="kv">
      <span>
        {label}
        {hint && <span className="kv-hint">{hint}</span>}
      </span>
      <span className="num">{children}</span>
    </div>
  );
}

/** Rate, route, minimum and fees of the current quote. */
export function OrderDetails({ order, asset, side }: { order: MarketOrder; asset: Asset; side: Side }) {
  const [open, setOpen] = useState(false);
  const [inverted, setInverted] = useState(false);
  const slippage = useSlippage();
  const q = order.quote;
  if (!q) return null;
  const perToken = side === "buy" ? q.amountIn / q.received : q.received / q.amountIn;
  const impact = q.impact;
  const off = order.offReference;
  return (
    <div className="details">
      <div className="details-head">
        <button className="rate num" onClick={() => setInverted((v) => !v)} aria-label="Show the rate the other way round">
          {inverted ? `1 USDC = ${fmtAmount(1 / perToken)} ${asset.code}` : `1 ${asset.code} = ${fmtNum(perToken, asset.dp)} USDC`}
          <Swap size={13} />
        </button>
        <button className="details-toggle" aria-expanded={open} aria-label={open ? "Hide details and fees" : "Show details and fees"} onClick={() => setOpen((v) => !v)}>
          <span className="num">
            At least {fmtAmount(q.minimum)} {order.receive.code}
          </span>
          <ChevronDown size={13} />
        </button>
      </div>
      <div className="collapse" data-open={open} inert={!open}>
        <div>
          <Line label="You receive at least" hint={`Or the order is cancelled (${slippage / 100}% protection)`}>
            {fmtAmount(q.minimum)} {order.receive.code}
          </Line>
          <Line label="Cost against market price">
            {impact === null ? "Not known" : <span className={impact > IMPACT_WARN_PCT ? "warn-text" : ""}>{impact <= 0.005 ? "None" : fmtPct(impact)}</span>}
          </Line>
          {off !== null && (
            <Line label="Against Chainlink price" hint="An independent price. All fees are included here.">
              <span className={off > REFERENCE_WARN_PCT ? "warn-text" : ""}>{Math.abs(off) < 0.005 ? "Same" : `${fmtPct(Math.abs(off))} ${off > 0 ? "worse" : "better"}`}</span>
            </Line>
          )}
          {q.fees.map((f) => (
            <Line key={f.label} label={f.label} hint={f.hint}>
              {f.value}
            </Line>
          ))}
          <Line label="Route">{q.via}</Line>
          <Line label="Time">{q.eta}</Line>
          <Line label="Arrives in">{order.receive.route === "base" ? "Your account on Base" : "Your Stellar wallet"}</Line>
        </div>
      </div>
    </div>
  );
}
