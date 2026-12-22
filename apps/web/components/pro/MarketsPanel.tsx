"use client";
import { takerFeeRate } from "@orbitfx/sdk";
import Link from "next/link";
import { useProMarkets } from "@/hooks/usePro";
import { DASH, fmtNum, fmtPct, fmtUsdCompact } from "@/lib/format";
import { PRO_MARKETS } from "@/lib/pro/markets";

export function MarketsPanel({ active }: { active: string }) {
  const q = useProMarkets();
  return (
    <div className="panel account-panel">
      <div className="panel-head">
        <span className="panel-title">Markets</span>
        {q.error && (
          <span className="down" style={{ marginLeft: "auto", fontSize: 11 }}>
            {q.error.message}
          </span>
        )}
      </div>
      <div className="account-body">
        <table className="grid">
          <thead>
            <tr>
              <th>Market</th>
              <th className="right">Price</th>
              <th className="right">24h</th>
              <th className="right">24h volume</th>
              <th className="right">Open interest</th>
              <th className="right">Taker fee</th>
              <th className="right">Max leverage</th>
            </tr>
          </thead>
          <tbody>
            {PRO_MARKETS.map((m) => {
              const d = q.data?.[m.coin];
              return (
                <tr key={m.id} aria-current={m.id === active ? "true" : undefined}>
                  <td>
                    <Link href={`/pro/${m.id}`} className="row" style={{ gap: 8 }}>
                      <span className="glyph" aria-hidden>
                        {m.glyph}
                      </span>
                      <span style={{ fontWeight: m.id === active ? 650 : 500 }}>{m.pair}</span>
                      {m.name !== m.pair && <span className="faint hide-sm">{m.name}</span>}
                    </Link>
                  </td>
                  <td className="right num">{d ? fmtNum(d.stats.mark, m.dp) : DASH}</td>
                  <td className={`right num ${d ? (d.stats.change >= 0 ? "up" : "down") : ""}`}>{d ? fmtPct(d.stats.change, 2, true) : DASH}</td>
                  <td className="right num">{d ? fmtUsdCompact(d.stats.volume) : DASH}</td>
                  <td className="right num">{d ? fmtUsdCompact(d.stats.openInterest) : DASH}</td>
                  <td className="right num">{d ? fmtPct(takerFeeRate(d.spec), 3) : DASH}</td>
                  <td className="right num">{d ? `${d.spec.maxLeverage}x` : DASH}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
