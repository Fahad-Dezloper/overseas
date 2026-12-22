"use client";
import { useState } from "react";
import { useNow } from "@/hooks/useNow";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useMarket, useTick } from "@/hooks/useVenue";
import { useWallet } from "@/hooks/useWallet";
import { isWrongNetwork } from "@/lib/chain/wallet";
import { directionHint, sideLabel } from "@/lib/derive";
import { DASH, fmtBpsPct, fmtDuration, fmtNum, fmtPrice, fmtUsd, fromDisplay, toDisplay } from "@/lib/format";
import { session } from "@/lib/hours";
import { metaOf } from "@/lib/markets";
import { venue } from "@/lib/venue";
import { Clock } from "../ui/icons";
import { useConnect } from "../wallet/WalletButton";

const SLIPPAGES = [0.1, 0.3, 0.5, 1];

const parse = (v: string) => {
  const n = Number(v.replace(/,/g, ""));
  return v.trim() === "" || !Number.isFinite(n) ? NaN : n;
};

export function NumField({
  label,
  value,
  onChange,
  unit,
  invalid,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: React.ReactNode;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <label className={`field${invalid ? " invalid" : ""}`}>
      <span className="label">{label}</span>
      <input inputMode="decimal" value={value} placeholder={placeholder ?? "0.00"} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} />
      {unit && <span className="unit">{unit}</span>}
    </label>
  );
}

export function OrderTicket({ market }: { market: string }) {
  const meta = metaOf(market);
  const m = useMarket(market);
  const tick = useTick(market);
  const now = useNow();
  const w = useWallet();
  const connect = useConnect();
  const exec = venue.execution();
  const balanceQ = useQuery<number | null>(w.address && venue.balance ? `account:${w.address}:balance` : null, () => venue.balance!(w.address!), { refreshMs: 15_000 });
  const setupQ = useQuery<boolean>(w.address && venue.needsSetup ? `account:${w.address}:setup` : null, () => venue.needsSetup!(w.address!), { refreshMs: 15_000 });

  const [isLong, setIsLong] = useState(true);
  const [collateral, setCollateral] = useState("100");
  const [lev, setLev] = useState(5);
  const [slip, setSlip] = useState(0.3);
  const [showTpSl, setShowTpSl] = useState(false);
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [busy, setBusy] = useState(false);

  const maxLev = m?.maxLeverage ?? meta.maxLeverage;
  const leverage = Math.min(lev, maxLev);
  // Order-book venues fill a buy at the ask and a sell at the bid.
  const ref = (isLong ? m?.ask : m?.bid) ?? tick?.price ?? 0;
  const coll = parse(collateral);
  const tpUsd = showTpSl ? fromDisplay(market, parse(tp)) : NaN;
  const slUsd = showTpSl ? fromDisplay(market, parse(sl)) : NaN;
  const hasTriggers = Number.isFinite(tpUsd) || Number.isFinite(slUsd);
  const q = m && coll > 0 ? venue.previewOpen(m, coll, leverage, isLong, ref, hasTriggers) : null;
  const acceptUsd = ref > 0 ? ref * (isLong ? 1 + slip / 100 : 1 - slip / 100) : NaN;
  const sess = now ? session(meta.fxHours, now) : { open: true };
  const balance = balanceQ.data ?? undefined;
  const totalCost = (Number.isFinite(coll) ? coll : 0) + (q?.extraFees ?? 0);

  const tpBad = Number.isFinite(tpUsd) && ref > 0 && (isLong ? tpUsd <= ref : tpUsd >= ref);
  const slBad = Number.isFinite(slUsd) && ref > 0 && (isLong ? slUsd >= ref : slUsd <= ref);
  const slPastLiq = Number.isFinite(slUsd) && q?.liqPrice && (isLong ? slUsd <= q.liqPrice : slUsd >= q.liqPrice);
  // "above" in the displayed quote: inverted pairs flip direction.
  const aboveFor = (wantHigherUsd: boolean) => (wantHigherUsd !== meta.invert ? "above" : "below");

  let problem: string | null = null;
  if (!m) problem = "Loading market…";
  else if (m.status === "disabled") problem = "New positions are disabled";
  else if (!sess.open || m.status === "closed") problem = "Market closed for the weekend";
  else if (m.status === "stale") problem = "Price feed stale: waiting for a fresh price";
  else if (m.status === "unavailable" || !(ref > 0)) problem = "No price available";
  else if (!(coll > 0)) problem = "Enter collateral";
  else if (q && q.netCollateral < m.minCollateral) problem = `Minimum collateral ${fmtUsd(m.minCollateral + q.openFee)}`;
  else if (q && (isLong ? m.oiCapLong : m.oiCapShort) !== undefined && (isLong ? m.oiLong : m.oiShort) + q.size > (isLong ? m.oiCapLong! : m.oiCapShort!)) problem = "Exceeds this side's open-interest cap";
  else if (tpBad) problem = `Take profit must be ${aboveFor(isLong)} the current price`;
  else if (slBad) problem = `Stop loss must be ${aboveFor(!isLong)} the current price`;
  else if (w.address && balance !== undefined && totalCost > balance + 1e-9) problem = "Insufficient balance";

  const submit = async () => {
    if (!q || problem || !m) return;
    setBusy(true);
    try {
      const ok = await venue.open({
        market,
        isLong,
        collateral: coll,
        leverage,
        refPrice: ref,
        slippageBps: slip * 100,
        tp: Number.isFinite(tpUsd) ? tpUsd : undefined,
        sl: Number.isFinite(slUsd) ? slUsd : undefined,
      });
      if (ok) {
        revalidate(`positions:${w.address}`);
        revalidate(`account:${w.address}`);
        setTimeout(() => revalidate(`positions:${w.address}`), 4000);
      }
    } finally {
      setBusy(false);
    }
  };

  const ticks = [1, ...[0.25, 0.5, 0.75].map((f) => Math.max(1, Math.round(maxLev * f))), maxLev].filter((v, i, a) => a.indexOf(v) === i);
  const fill = ((leverage - 1) / Math.max(1, maxLev - 1)) * 100;
  const roe = (target: number) => {
    if (!q || !Number.isFinite(target) || !(ref > 0)) return null;
    const move = (target - ref) / ref;
    return ((isLong ? move : -move) * q.size) / q.netCollateral;
  };
  const tpRoe = roe(tpUsd);
  const slRoe = roe(slUsd);
  const nextFill = exec.nextFillAt && now ? exec.nextFillAt(now) - now : NaN;
  const Setup = venue.Setup;
  const quoteCcy = meta.pair.split("/")[1];

  return (
    <div className="panel ticket">
      <div className="panel-head">
        <span className="panel-title">Market order</span>
        <span className="faint" style={{ marginLeft: "auto", fontSize: 11 }}>
          {exec.short}
          {Number.isFinite(nextFill) ? <span className="num"> · {fmtDuration(nextFill)}</span> : null}
        </span>
      </div>
      <div className="panel-body col" style={{ gap: 12 }}>
        <div className="col" style={{ gap: 4 }}>
          <div className="seg side" role="group" aria-label="Side">
            <button data-side="long" aria-pressed={isLong} onClick={() => setIsLong(true)}>
              Long {meta.asset}
            </button>
            <button data-side="short" aria-pressed={!isLong} onClick={() => setIsLong(false)}>
              Short {meta.asset}
            </button>
          </div>
          <span className="faint" style={{ fontSize: 11 }}>
            {directionHint(market, isLong)}
          </span>
        </div>

        <div className="col" style={{ gap: 6 }}>
          <div className="row" style={{ justifyContent: "space-between", fontSize: 11 }}>
            <span className="muted">Collateral</span>
            <span className="faint num">
              Available{" "}
              <button
                className="linkish"
                disabled={balance === undefined}
                onClick={() => balance !== undefined && setCollateral(Math.max(0, balance - (q?.extraFees ?? 0) - 0.01).toFixed(2))}
                title="Use full balance"
              >
                {balance !== undefined && balance !== null ? `${fmtNum(balance)} USDC` : DASH}
              </button>
            </span>
          </div>
          <NumField label="Pay" value={collateral} onChange={setCollateral} unit="USDC" invalid={problem === "Insufficient balance"} />
        </div>

        <div className="col" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted" style={{ fontSize: 11 }}>
              Leverage
            </span>
            <label className="field" style={{ height: 26, width: 74, padding: "0 6px" }}>
              <input
                inputMode="decimal"
                aria-label="Leverage"
                value={String(leverage)}
                onChange={(e) => {
                  const v = parse(e.target.value);
                  if (Number.isFinite(v)) setLev(Math.max(1, Math.min(maxLev, v)));
                }}
              />
              <span className="unit">x</span>
            </label>
          </div>
          <div className="slider">
            <input
              type="range"
              min={1}
              max={maxLev}
              step={maxLev > 10 ? 1 : 0.5}
              value={leverage}
              onChange={(e) => setLev(Number(e.target.value))}
              style={{ ["--fill" as string]: `${fill}%` }}
              aria-label="Leverage slider"
            />
            <div className="ticks">
              {ticks.map((t) => (
                <button
                  key={t}
                  style={{ left: `${((t - 1) / Math.max(1, maxLev - 1)) * 100}%`, transform: t === 1 ? "none" : t === maxLev ? "translateX(-100%)" : undefined }}
                  onClick={() => setLev(t)}
                >
                  {t}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="kv">
          <span>Position size</span>
          <span className="num" style={{ fontWeight: 600 }}>
            {q ? fmtUsd(q.size) : DASH}
            {q && ref > 0 ? (
              <span className="faint">
                {" "}
                · {fmtNum(q.size / ref, ref > 100 ? 3 : 0)} {meta.asset}
              </span>
            ) : null}
          </span>
        </div>

        <div className="col" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted" style={{ fontSize: 11 }} title="If the fill would be worse than this, the order is not filled and your collateral is returned">
              Max slippage
            </span>
            <div className="chips" role="group" aria-label="Max slippage">
              {SLIPPAGES.map((s) => (
                <button key={s} className="chip" aria-pressed={slip === s} onClick={() => setSlip(s)}>
                  {s}%
                </button>
              ))}
            </div>
          </div>
          <div className="kv">
            <span>Acceptable price</span>
            <span className="num">{fmtPrice(market, toDisplay(market, acceptUsd))}</span>
          </div>
        </div>

        <div className="col" style={{ gap: 6 }}>
          <label className="row" style={{ gap: 6, cursor: "pointer", fontSize: 12 }}>
            <input type="checkbox" checked={showTpSl} onChange={(e) => setShowTpSl(e.target.checked)} />
            <span>Take profit / stop loss</span>
          </label>
          {showTpSl && (
            <div className="col" style={{ gap: 6 }}>
              <NumField label="TP" value={tp} onChange={setTp} unit={tpRoe !== null ? <span className={tpRoe >= 0 ? "up" : "down"}>{`${tpRoe >= 0 ? "+" : ""}${(tpRoe * 100).toFixed(0)}%`}</span> : quoteCcy} invalid={tpBad} placeholder={`Price ${aboveFor(isLong)} entry`} />
              <NumField label="SL" value={sl} onChange={setSl} unit={slRoe !== null ? <span className={slRoe >= 0 ? "up" : "down"}>{`${slRoe >= 0 ? "+" : ""}${(slRoe * 100).toFixed(0)}%`}</span> : quoteCcy} invalid={slBad} placeholder={`Price ${aboveFor(!isLong)} entry`} />
              {slPastLiq && <div className="callout warn">This stop loss is past the liquidation price, so liquidation would happen first.</div>}
              {exec.triggerFee ? <div className="note">Adds a {fmtUsd(exec.triggerFee)} keeper fee, refunded if the trigger never runs.</div> : null}
            </div>
          )}
        </div>

        {!w.address ? (
          <button className="btn primary lg block" onClick={connect}>
            Connect wallet to trade
          </button>
        ) : isWrongNetwork(w) ? (
          <button className="btn lg block" disabled>
            Switch wallet to {venue.network}
          </button>
        ) : setupQ.data && Setup ? (
          <div className="callout">
            <Setup compact />
          </div>
        ) : (
          <button className={`btn lg block ${isLong ? "long" : "short"}`} disabled={!!problem || busy || !q} onClick={submit}>
            {busy ? <span className="spinner" /> : null}
            {problem ?? `${sideLabel(market, isLong)} · ${q ? fmtUsd(q.size, 0) : ""}`}
          </button>
        )}

        <div className="col">
          <div className="kv">
            <span className="hint" title="Fill price if the market doesn't move before execution">
              Est. entry
            </span>
            <span className="num">{fmtPrice(market, toDisplay(market, ref))}</span>
          </div>
          <div className="kv">
            <span className="hint" title="Estimated at the entry price with no fees accrued yet">
              Liquidation price
            </span>
            <span className="num">{q ? (q.liqPrice ? fmtPrice(market, toDisplay(market, q.liqPrice)) : "None") : DASH}</span>
          </div>
          <div className="kv">
            <span className="hint" title="Size divided by collateral after the open fee">
              Effective leverage
            </span>
            <span className="num">{q ? `${q.leverage.toFixed(2)}x` : DASH}</span>
          </div>
          <div className="kv">
            <span className="hint" title={m ? `${fmtBpsPct(m.openFeeBps)} of size, taken from collateral` : ""}>
              Open fee
            </span>
            <span className="num">{q ? fmtUsd(q.openFee) : DASH}</span>
          </div>
          {q && q.extraFees > 0 && (
            <div className="kv">
              <span className="hint" title="Paid to whoever executes your order: a permissionless keeper">
                Execution fee
              </span>
              <span className="num">{fmtUsd(q.extraFees)}</span>
            </div>
          )}
          {q?.maxPayout !== undefined && (
            <div className="kv">
              <span className="hint" title="Each position's profit is capped and reserved by the liquidity pool, so a win is always payable">
                Max payout
              </span>
              <span className="num">{fmtUsd(q.maxPayout, 0)}</span>
            </div>
          )}
          <div className="kv">
            <span className="hint" title="Funding is skew-based: the larger side pays the smaller side">
              Funding (APR)
            </span>
            <span className="num">
              {m ? (m.fundingAprBps === 0 ? "0.00%" : `${isLong === m.fundingAprBps > 0 ? "You pay" : "You earn"} ${fmtBpsPct(Math.abs(m.fundingAprBps))}`) : DASH}
            </span>
          </div>
          {m && m.borrowAprBps > 0 && (
            <div className="kv">
              <span>Borrow (APR)</span>
              <span className="num">{fmtBpsPct(m.borrowAprBps)}</span>
            </div>
          )}
        </div>

        <div className="callout row" style={{ alignItems: "flex-start", gap: 8 }}>
          <Clock size={14} style={{ flex: "none", marginTop: 1 }} />
          <span>{exec.explain}</span>
        </div>
      </div>
    </div>
  );
}
