"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useFills, useRounds } from "@/hooks/useVenue";
import { fmtNum, fmtPrice, fmtTime, toDisplay } from "@/lib/format";
import { liveFills } from "@/lib/live";
import { venue, type VenueFill } from "@/lib/venue";

const EMPTY: VenueFill[] = [];

function SkelRows({ cols }: { cols: number }) {
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => (
        <tr key={i}>
          <td colSpan={cols}>
            <span className="skel" style={{ width: "100%" }} />
          </td>
        </tr>
      ))}
    </>
  );
}

function Rounds({ market }: { market: string }) {
  const q = useRounds(market);
  const rows = q.data ?? [];
  return (
    <table className="grid compact">
      <thead>
        <tr>
          <th>Round (UTC)</th>
          <th className="right">Price</th>
          <th className="right">Δ</th>
        </tr>
      </thead>
      <tbody>
        {q.loading && <SkelRows cols={3} />}
        {rows.map((r, i) => {
          const p = toDisplay(market, r.price);
          const prev = rows[i + 1] ? toDisplay(market, rows[i + 1]!.price) : NaN;
          const d = p / prev - 1;
          const cls = d > 0 ? "up" : d < 0 ? "down" : "";
          return (
            <tr key={r.ts}>
              <td className="num muted">{new Date(r.ts * 1000).toISOString().slice(11, 16)}</td>
              <td className={`right num ${cls}`}>{fmtPrice(market, p)}</td>
              <td className={`right num ${cls || "faint"}`}>{Number.isFinite(d) ? `${d >= 0 ? "+" : ""}${(d * 1e4).toFixed(1)}bp` : ""}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const KIND_LABEL: Record<VenueFill["kind"], string> = { open: "Open", close: "Close", take_profit: "TP", stop_loss: "SL", liquidation: "Liq." };

function Fills({ market }: { market: string }) {
  const q = useFills(market);
  const pushed = useSyncExternalStore(liveFills.subscribe, liveFills.get, () => EMPTY);
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return [...pushed.filter((t) => t.market === market), ...(q.data ?? [])]
      .filter((t) => {
        const k = `${t.txUrl ?? t.id}-${t.kind === "open" ? "o" : "c"}-${t.size}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 40);
  }, [pushed, q.data, market]);

  return (
    <table className="grid compact">
      <thead>
        <tr>
          <th>Time</th>
          <th>Side</th>
          <th className="right">Size $</th>
          <th className="right">Price</th>
        </tr>
      </thead>
      <tbody>
        {q.loading && <SkelRows cols={4} />}
        {!q.loading && rows.length === 0 && (
          <tr>
            <td colSpan={4} className="empty">
              No fills yet
            </td>
          </tr>
        )}
        {rows.map((t) => {
          // Opening a long buys, closing a long sells.
          const buy = t.kind === "open" ? t.isLong : !t.isLong;
          const time = fmtTime(t.ts);
          return (
            <tr key={t.id} title={`${KIND_LABEL[t.kind]} ${t.isLong ? "long" : "short"}${t.isBot ? " · labelled testnet bot account" : ""}`}>
              <td className="num muted">
                {t.txUrl ? (
                  <a href={t.txUrl} target="_blank" rel="noreferrer">
                    {time}
                  </a>
                ) : (
                  time
                )}
              </td>
              <td>
                <span className={buy ? "up" : "down"} style={{ fontWeight: 550 }}>
                  {KIND_LABEL[t.kind]} {t.isLong ? "L" : "S"}
                </span>
                {t.isBot && <span className="tag bot-tag">bot</span>}
              </td>
              <td className="right num">{fmtNum(t.size, 0)}</td>
              <td className="right num">{fmtPrice(market, toDisplay(market, t.price))}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TapePanel({ market }: { market: string }) {
  const [tab, setTab] = useState<"fills" | "rounds">("fills");
  return (
    <div className="panel tape-panel">
      <div className="panel-head">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "fills"} onClick={() => setTab("fills")}>
            Fills
          </button>
          {venue.rounds && (
            <button role="tab" aria-selected={tab === "rounds"} onClick={() => setTab("rounds")}>
              Oracle rounds
            </button>
          )}
        </div>
      </div>
      <div className="tape-body">{tab === "fills" || !venue.rounds ? <Fills market={market} /> : <Rounds market={market} />}</div>
    </div>
  );
}
