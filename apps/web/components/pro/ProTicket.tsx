"use client";
import { estimatePerp, takerFeeRate } from "@orbitfx/sdk";
import Link from "next/link";
import { useState } from "react";
import { useBook, useProMarkets, useStats } from "@/hooks/usePro";
import { DASH, fmtNum, fmtPct, fmtUsd } from "@/lib/format";
import type { ProMarket } from "@/lib/pro/markets";
import { NumField } from "../trade/OrderTicket";

/** Practice markets that follow the same price. */
const PRACTICE: Record<string, string | undefined> = { GOLD: "XAU", EUR: "EUR" };

export function ProTicket({ market }: { market: ProMarket }) {
  const spec = useProMarkets().data?.[market.coin]?.spec;
  const book = useBook(market.coin);
  const stats = useStats(market.coin);
  const [long, setLong] = useState(true);
  const [margin, setMargin] = useState("100");
  const [lev, setLev] = useState(5);

  const max = spec?.maxLeverage ?? 25;
  const amount = Number(margin);
  const valid = amount > 0;
  const e = spec && book && valid ? estimatePerp(book, spec, { long, margin: amount, leverage: Math.min(lev, max) }) : null;
  const fundingDay = stats && e ? stats.funding * 24 * e.notional * (long ? 1 : -1) : NaN;
  const practice = PRACTICE[market.id];

  return (
    <div className="panel ticket">
      <div className="panel-head">
        <span className="panel-title">Order estimate</span>
        <span className="faint" style={{ marginLeft: "auto", fontSize: 11 }}>
          Live order book
        </span>
      </div>
      <div className="panel-body col" style={{ gap: 12 }}>
        <div className="seg side" role="group" aria-label="Side">
          <button data-side="long" aria-pressed={long} onClick={() => setLong(true)}>
            Long
          </button>
          <button data-side="short" aria-pressed={!long} onClick={() => setLong(false)}>
            Short
          </button>
        </div>
        <NumField label="Margin" value={margin} onChange={setMargin} unit="USDC" invalid={margin !== "" && !valid} />
        <div className="slider col" style={{ gap: 6 }}>
          <div className="kv">
            <span>Leverage</span>
            <span className="num" style={{ fontWeight: 600 }}>
              {Math.min(lev, max)}x
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={max}
            value={Math.min(lev, max)}
            onChange={(ev) => setLev(Number(ev.target.value))}
            style={{ ["--fill" as string]: `${((Math.min(lev, max) - 1) / (max - 1)) * 100}%` }}
            aria-label="Leverage"
          />
        </div>

        <div className="col">
          <div className="kv">
            <span>Position size</span>
            <span className="num">{e ? `${fmtUsd(e.notional)} · ${fmtNum(e.size, spec!.szDecimals)}` : DASH}</span>
          </div>
          <div className="kv">
            <span>Average entry</span>
            <span className="num">{e ? fmtNum(e.entry, market.dp) : DASH}</span>
          </div>
          <div className="kv">
            <span>Liquidation price</span>
            <span className="num">{e ? (e.liquidation ? fmtNum(e.liquidation, market.dp) : "None") : DASH}</span>
          </div>
          <div className="kv">
            <span className="hint" title="Venue fee for an account with no volume discount, charged on the full position size">
              Fee to open{spec ? ` (${fmtPct(takerFeeRate(spec), 3)})` : ""}
            </span>
            <span className="num">{e ? fmtUsd(e.openFee) : DASH}</span>
          </div>
          <div className="kv">
            <span className="hint" title="What crossing the spread and the depth of the book costs against the middle price">
              Price impact
            </span>
            <span className="num">{e ? fmtUsd(e.impact) : DASH}</span>
          </div>
          <div className="kv">
            <span className="hint" title="At the current hourly rate, which changes">
              Funding per day
            </span>
            <span className="num">{Number.isFinite(fundingDay) ? `${Math.abs(fundingDay) < 0.005 ? "" : fundingDay > 0 ? "You pay " : "You earn "}${fmtUsd(Math.abs(fundingDay))}` : DASH}</span>
          </div>
        </div>

        {valid && spec && book && !e && <div className="callout warn">This size does not fit the visible order book, or is below the smallest order. Change the margin or leverage.</div>}

        <button className="btn lg block" disabled>
          Live orders are off
        </button>
        <p className="note" style={{ margin: 0 }}>
          Prices are real; nothing here places an order.{" "}
          {practice && (
            <>
              <Link href={`/trade/${practice}`} style={{ textDecoration: "underline" }}>
                Practise this market
              </Link>{" "}
              with test money.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
