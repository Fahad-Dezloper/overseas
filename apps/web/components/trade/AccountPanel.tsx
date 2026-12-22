"use client";
import Link from "next/link";
import { useState } from "react";
import { useNow } from "@/hooks/useNow";
import { revalidate } from "@/hooks/useQuery";
import { useVenueAccount } from "@/hooks/useVenue";
import { useWallet } from "@/hooks/useWallet";
import { DASH, fmtDateTime, fmtDuration, fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd, fromDisplay, toDisplay } from "@/lib/format";
import { metaOf } from "@/lib/markets";
import { venue, type VenueOrder, type VenuePosition } from "@/lib/venue";
import { Close, External } from "../ui/icons";
import { useConnect } from "../wallet/WalletButton";
import { NumField } from "./OrderTicket";

type Tab = "positions" | "orders" | "history";

function Side({ isLong }: { isLong: boolean }) {
  return <span className={`side-tag ${isLong ? "up" : "down"}`}>{isLong ? "Long" : "Short"}</span>;
}

function MarketCell({ market }: { market: string }) {
  return (
    <Link href={`/trade/${market}`} style={{ fontWeight: 600 }}>
      {metaOf(market).pair}
    </Link>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog">
        <div className="dialog-head">
          {title}
          <button className="icon-btn" style={{ marginLeft: "auto" }} aria-label="Close" onClick={onClose}>
            <Close />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
      </div>
    </div>
  );
}

function refresh(address?: string) {
  revalidate(`positions:${address}`);
  revalidate(`account:${address}`);
  setTimeout(() => revalidate(`positions:${address}`), 4000);
}

function CloseDialog({ p, onClose }: { p: VenuePosition; onClose: () => void }) {
  const w = useWallet();
  const [slip, setSlip] = useState(0.5);
  const [busy, setBusy] = useState(false);
  const exec = venue.execution();
  const mark = p.markPrice ?? p.entryPrice;
  const worst = mark * (p.isLong ? 1 - slip / 100 : 1 + slip / 100);
  return (
    <Dialog title={`Close ${p.isLong ? "long" : "short"} ${metaOf(p.market).pair}`} onClose={onClose}>
      <div className="kv">
        <span>Size</span>
        <span className="num">{fmtUsd(p.size)}</span>
      </div>
      <div className="kv">
        <span>Current price</span>
        <span className="num">{fmtPrice(p.market, toDisplay(p.market, mark))}</span>
      </div>
      <div className="kv">
        <span>Unrealised PnL (after fees accrued)</span>
        <span className={`num ${p.pnl !== null ? (p.pnl >= 0 ? "up" : "down") : ""}`}>{p.pnl !== null ? fmtSignedUsd(p.pnl) : DASH}</span>
      </div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="muted" style={{ fontSize: 12 }}>
          Max slippage
        </span>
        <div className="chips">
          {[0.1, 0.3, 0.5, 1].map((s) => (
            <button key={s} className="chip" aria-pressed={slip === s} onClick={() => setSlip(s)}>
              {s}%
            </button>
          ))}
        </div>
      </div>
      <div className="kv">
        <span>Worst accepted price</span>
        <span className="num">{fmtPrice(p.market, toDisplay(p.market, worst))}</span>
      </div>
      <div className="note">{exec.mode === "next-oracle-round" ? "The close executes at the next oracle round, like an open. A close fee and any fees accrued are deducted from the payout." : "Closes immediately at the best available price, within your slippage."}</div>
      <button
        className={`btn lg block ${p.isLong ? "short" : "long"}`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await venue.close(p, slip * 100);
          setBusy(false);
          if (ok) {
            refresh(w.address);
            onClose();
          }
        }}
      >
        {busy ? <span className="spinner" /> : null} Close position
      </button>
    </Dialog>
  );
}

function TriggersDialog({ p, onClose }: { p: VenuePosition; onClose: () => void }) {
  const w = useWallet();
  const meta = metaOf(p.market);
  const dp = meta.dp;
  const fmtIn = (usd: number | null) => (usd ? toDisplay(p.market, usd).toFixed(dp) : "");
  const [tp, setTp] = useState(fmtIn(p.tp));
  const [sl, setSl] = useState(fmtIn(p.sl));
  const [busy, setBusy] = useState(false);
  const mark = p.markPrice ?? p.entryPrice;
  const tpUsd = tp ? fromDisplay(p.market, Number(tp)) : null;
  const slUsd = sl ? fromDisplay(p.market, Number(sl)) : null;
  const tpBad = tpUsd !== null && (p.isLong ? tpUsd <= mark : tpUsd >= mark);
  const slBad = slUsd !== null && (p.isLong ? slUsd >= mark : slUsd <= mark);
  const pnlAt = (usd: number | null) => (usd ? ((p.isLong ? 1 : -1) * (usd - p.entryPrice) * p.size) / p.entryPrice : null);
  const tpPnl = pnlAt(tpUsd);
  const slPnl = pnlAt(slUsd);
  const exec = venue.execution();
  return (
    <Dialog title={`TP / SL · ${p.isLong ? "Long" : "Short"} ${meta.pair}`} onClose={onClose}>
      <div className="kv">
        <span>Entry / current</span>
        <span className="num">
          {fmtPrice(p.market, toDisplay(p.market, p.entryPrice))} / {fmtPrice(p.market, toDisplay(p.market, mark))}
        </span>
      </div>
      <NumField label="Take profit" value={tp} onChange={setTp} invalid={tpBad} placeholder={DASH} unit={tpPnl !== null ? <span className={tpPnl >= 0 ? "up" : "down"}>{fmtSignedUsd(tpPnl, 0)}</span> : undefined} />
      <NumField label="Stop loss" value={sl} onChange={setSl} invalid={slBad} placeholder={DASH} unit={slPnl !== null ? <span className={slPnl >= 0 ? "up" : "down"}>{fmtSignedUsd(slPnl, 0)}</span> : undefined} />
      {p.liqPrice && slUsd && (p.isLong ? slUsd <= p.liqPrice : slUsd >= p.liqPrice) ? <div className="callout warn">Stop loss is past the liquidation price.</div> : null}
      <div className="note">
        Leave a field empty to remove it. {exec.mode === "next-oracle-round" ? "Triggers only on oracle rounds published after you save, so there is no look-ahead." : ""}
        {exec.triggerFee && !p.tp && !p.sl ? ` A ${fmtUsd(exec.triggerFee)} keeper fee is escrowed and refunded if unused.` : ""}
      </div>
      <button
        className="btn primary lg block"
        disabled={busy || tpBad || slBad}
        onClick={async () => {
          setBusy(true);
          const ok = await venue.setTriggers(p, tpUsd, slUsd);
          setBusy(false);
          if (ok) {
            refresh(w.address);
            onClose();
          }
        }}
      >
        {busy ? <span className="spinner" /> : null} {tpBad ? "TP on the wrong side of the price" : slBad ? "SL on the wrong side of the price" : "Save"}
      </button>
    </Dialog>
  );
}

function PendingCountdown({ fillsAt, cancellableAt, now }: { fillsAt?: number; cancellableAt?: number; now: number }) {
  if (!now) return <span className="faint">…</span>;
  if (cancellableAt && now >= cancellableAt) return <span className="warn">Expired: cancel to refund</span>;
  if (fillsAt && now < fillsAt)
    return (
      <span className="row" style={{ gap: 6 }}>
        <span className="spinner" style={{ width: 10, height: 10 }} />
        Waiting for oracle round <span className="num">{fmtDuration(fillsAt - now)}</span>
      </span>
    );
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="spinner" style={{ width: 10, height: 10 }} /> Round due, awaiting keeper
    </span>
  );
}

function PositionsTable({ positions, onClose, onTriggers }: { positions: VenuePosition[]; onClose: (p: VenuePosition) => void; onTriggers: (p: VenuePosition) => void }) {
  const now = useNow();
  const w = useWallet();
  if (!positions.length) return <div className="empty">No open positions</div>;
  return (
    <div className="table-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>Market</th>
            <th>Side</th>
            <th className="right">Size</th>
            <th className="right">Collateral</th>
            <th className="right">Lev.</th>
            <th className="right">Entry</th>
            <th className="right">Mark</th>
            <th className="right">Liq.</th>
            <th className="right">PnL (ROE)</th>
            <th className="right">TP / SL</th>
            <th className="right" />
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => {
            const roe = p.pnl !== null ? p.pnl / p.collateral : NaN;
            const pend = p.closePendingSince;
            const cancelAt = venue.closeCancellableAt?.(p);
            return (
              <tr key={p.id}>
                <td>
                  <MarketCell market={p.market} />
                </td>
                <td>
                  <Side isLong={p.isLong} />
                </td>
                <td className="right num">{fmtUsd(p.size)}</td>
                <td className="right num">{fmtUsd(p.collateral)}</td>
                <td className="right num">{(p.size / p.collateral).toFixed(1)}x</td>
                <td className="right num">{fmtPrice(p.market, toDisplay(p.market, p.entryPrice))}</td>
                <td className="right num">{fmtPrice(p.market, toDisplay(p.market, p.markPrice))}</td>
                <td className="right num warn">{p.liqPrice ? fmtPrice(p.market, toDisplay(p.market, p.liqPrice)) : DASH}</td>
                <td className={`right num ${p.pnl === null ? "" : p.pnl >= 0 ? "up" : "down"}`} title={p.accruedFees ? `Includes ${fmtUsd(p.accruedFees)} borrow + funding accrued` : undefined}>
                  {p.pnl !== null ? (
                    <>
                      {fmtSignedUsd(p.pnl)} <span style={{ opacity: 0.75 }}>({fmtPct(roe, 1, true)})</span>
                    </>
                  ) : (
                    <span className="faint" title="Health unavailable: market closed or price stale">
                      {DASH}
                    </span>
                  )}
                </td>
                <td className="right num">
                  <button className="linkish" onClick={() => onTriggers(p)} title="Edit take profit / stop loss">
                    {p.tp ? fmtPrice(p.market, toDisplay(p.market, p.tp)) : DASH} / {p.sl ? fmtPrice(p.market, toDisplay(p.market, p.sl)) : DASH}
                  </button>
                </td>
                <td className="right">
                  {pend ? (
                    <span className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                      <span className="muted" style={{ fontSize: 11 }}>
                        <PendingCountdown fillsAt={venue.execution().nextFillAt?.(pend)} cancellableAt={cancelAt} now={now} />
                      </span>
                      {cancelAt && now >= cancelAt && venue.cancelClose && (
                        <button
                          className="btn sm"
                          onClick={async () => {
                            if (await venue.cancelClose!(p)) refresh(w.address);
                          }}
                        >
                          Cancel close
                        </button>
                      )}
                    </span>
                  ) : (
                    <span className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                      <button className="btn sm" onClick={() => onTriggers(p)}>
                        TP/SL
                      </button>
                      <button className="btn sm" onClick={() => onClose(p)}>
                        Close
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function OrdersTable({ orders }: { orders: VenueOrder[] }) {
  const now = useNow();
  const w = useWallet();
  const [busy, setBusy] = useState<string | null>(null);
  if (!orders.length) return <div className="empty">No orders yet</div>;
  return (
    <div className="table-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>Placed</th>
            <th>Market</th>
            <th>Side</th>
            <th className="right">Size</th>
            <th className="right">Collateral</th>
            <th className="right">Acceptable</th>
            <th>Status</th>
            <th className="right" />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const canCancel = o.status === "pending" && (!o.cancellableAt || now >= o.cancellableAt);
            return (
              <tr key={o.id}>
                <td className="num muted">
                  {o.txUrl ? (
                    <a href={o.txUrl} target="_blank" rel="noreferrer">
                      {fmtDateTime(o.createdAt)} <External size={10} />
                    </a>
                  ) : (
                    fmtDateTime(o.createdAt)
                  )}
                </td>
                <td>
                  <MarketCell market={o.market} />
                </td>
                <td>
                  <Side isLong={o.isLong} />
                </td>
                <td className="right num">{fmtUsd(o.size)}</td>
                <td className="right num">{fmtUsd(o.collateral)}</td>
                <td className="right num">{fmtPrice(o.market, toDisplay(o.market, o.acceptablePrice))}</td>
                <td>
                  {o.status === "pending" ? (
                    <PendingCountdown fillsAt={o.fillsAt} cancellableAt={o.cancellableAt} now={now} />
                  ) : o.status === "filled" ? (
                    <span className="tag">Filled</span>
                  ) : (
                    <span className="row" style={{ gap: 6 }}>
                      <span className="tag warn">{o.status === "cancelled" ? "Cancelled" : "Refunded"}</span>
                      {o.reason && o.status !== "cancelled" ? <span className="faint">{o.reason}</span> : null}
                    </span>
                  )}
                </td>
                <td className="right">
                  {o.status === "pending" && (
                    <button
                      className="btn sm"
                      disabled={!canCancel || busy === o.id}
                      title={canCancel ? "Cancel and refund collateral" : `Cancellable once expired${o.cancellableAt && now ? ` (in ${fmtDuration(o.cancellableAt - now)})` : ""}`}
                      onClick={async () => {
                        setBusy(o.id);
                        if (await venue.cancelOrder(o)) refresh(w.address);
                        setBusy(null);
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const KIND: Record<string, string> = { close: "Closed", take_profit: "Take profit", stop_loss: "Stop loss", liquidation: "Liquidated" };

function HistoryTable({ rows }: { rows: NonNullable<ReturnType<typeof useVenueAccount>["data"]>["history"] }) {
  if (!rows.length) return <div className="empty">No closed positions yet</div>;
  return (
    <div className="table-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>Closed</th>
            <th>Market</th>
            <th>Side</th>
            <th className="right">Size</th>
            <th className="right">Entry</th>
            <th className="right">Exit</th>
            <th className="right">PnL</th>
            <th className="right">Fees</th>
            <th className="right">Payout</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.id}>
              <td className="num muted">{h.closedAt ? fmtDateTime(h.closedAt) : DASH}</td>
              <td>
                <MarketCell market={h.market} />
              </td>
              <td>
                <Side isLong={h.isLong} />
              </td>
              <td className="right num">{fmtUsd(h.size)}</td>
              <td className="right num">{fmtPrice(h.market, toDisplay(h.market, h.entryPrice))}</td>
              <td className="right num">{fmtPrice(h.market, toDisplay(h.market, h.exitPrice))}</td>
              <td className={`right num ${h.pnl === null ? "" : h.pnl >= 0 ? "up" : "down"}`}>{h.pnl !== null ? fmtSignedUsd(h.pnl) : DASH}</td>
              <td className="right num">{h.fees !== null ? fmtNum(h.fees) : DASH}</td>
              <td className="right num">{h.payout !== null ? fmtUsd(h.payout) : DASH}</td>
              <td>
                <span className={`tag${h.kind === "liquidation" ? " down" : ""}`}>{KIND[h.kind]}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AccountPanel() {
  const w = useWallet();
  const connect = useConnect();
  const acc = useVenueAccount(w.address);
  const [tab, setTab] = useState<Tab>("positions");
  const [closing, setClosing] = useState<VenuePosition | null>(null);
  const [editing, setEditing] = useState<VenuePosition | null>(null);
  const d = acc.data;
  const pending = d?.orders.filter((o) => o.status === "pending").length ?? 0;

  return (
    <div className="panel account-panel">
      <div className="panel-head">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")}>
            Positions {d ? <span className="count">{d.positions.length}</span> : null}
          </button>
          <button role="tab" aria-selected={tab === "orders"} onClick={() => setTab("orders")}>
            Orders {pending ? <span className="count">{pending}</span> : null}
          </button>
          <button role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>
            History
          </button>
        </div>
        {d && d.positions.length > 0 && (
          <span className="num hide-sm" style={{ marginLeft: "auto", fontSize: 12 }}>
            <span className="faint">Unrealised </span>
            {(() => {
              const t = d.positions.reduce((s, p) => s + (p.pnl ?? 0), 0);
              return <span className={t >= 0 ? "up" : "down"}>{fmtSignedUsd(t)}</span>;
            })()}
          </span>
        )}
      </div>
      <div className="account-body">
        {!w.address ? (
          <div className="empty">
            <button className="btn" onClick={connect}>
              Connect wallet
            </button>
            <div style={{ marginTop: 8 }}>to see positions, orders and history</div>
          </div>
        ) : acc.loading ? (
          <div className="panel-body col" style={{ gap: 8 }}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="skel" style={{ width: "100%", height: 18 }} />
            ))}
          </div>
        ) : acc.error && !d ? (
          <div className="empty down">Couldn&apos;t load your account: {acc.error.message}</div>
        ) : d ? (
          tab === "positions" ? (
            <PositionsTable positions={d.positions} onClose={setClosing} onTriggers={setEditing} />
          ) : tab === "orders" ? (
            <OrdersTable orders={d.orders} />
          ) : (
            <HistoryTable rows={d.history} />
          )
        ) : null}
      </div>
      {closing && <CloseDialog p={closing} onClose={() => setClosing(null)} />}
      {editing && <TriggersDialog p={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
