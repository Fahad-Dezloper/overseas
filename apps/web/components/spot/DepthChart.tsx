"use client";
import { useDepth } from "@/hooks/useLive";
import type { Asset } from "@/lib/assets";
import { fmtNum, fmtUsdCompact } from "@/lib/format";
import type { Level } from "@/lib/trade/book";
import { Empty, Skeleton } from "../ui/Feedback";

/** Orders further from the middle than this are left out, in percent. */
const REACH = 2;

/** How much can be bought and sold up to each price. */
export function DepthChart({ asset }: { asset: Asset }) {
  const q = useDepth(asset);
  if (!q.data)
    return q.error ? (
      <Empty title="The depth could not be loaded" error onRetry={() => void q.refetch()}>
        {q.error.message}
      </Empty>
    ) : (
      <div className="pad grow">
        <Skeleton width="100%" height={240} />
      </div>
    );
  const { mid } = q.data;
  if (mid === null) return <Empty title="No orders right now" />;
  const near = (rows: Level[]) => rows.filter((l) => Math.abs(l.price / mid - 1) * 100 <= REACH);
  const bids = near(q.data.bids);
  const asks = near(q.data.asks);
  const far = Math.max(...[...bids, ...asks].map((l) => Math.abs(l.price - mid)), mid * 0.0001) * 1.05;
  const top = Math.max(bids.at(-1)?.total ?? 0, asks.at(-1)?.total ?? 0) * 1.1 || 1;
  const x = (p: number) => 50 + ((p - mid) / far) * 50;
  const y = (v: number) => 100 - (v / top) * 100;
  const steps = (rows: Level[], edge: number) => {
    let d = "";
    let last = 100;
    for (const l of rows) {
      d += ` H${x(l.price)} V${y(l.total)}`;
      last = y(l.total);
    }
    return rows.length ? { area: `M${x(rows[0]!.price)} 100${d} H${edge} V100 Z`, line: `M${x(rows[0]!.price)} 100${d} H${edge}`, last } : null;
  };
  const sides = [
    { side: "bid", ...steps(bids, 0) },
    { side: "ask", ...steps(asks, 100) },
  ];
  return (
    <div className="depth">
      <div className="depth-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${fmtUsdCompact(bids.at(-1)?.total ?? 0)} of buy orders and ${fmtUsdCompact(asks.at(-1)?.total ?? 0)} of sell orders near the price`}>
          {sides.map((s) => s.area && (
            <g key={s.side} className={s.side}>
              <path d={s.area} />
              <path d={s.line} className="edge" />
            </g>
          ))}
        </svg>
        <strong className="depth-mid num">{fmtNum(mid, asset.dp + 1)}</strong>
        {[0.25, 0.5, 0.75].map((v) => (
          <span key={v} className="depth-level num" style={{ top: `${100 - v * 100}%` }}>
            {fmtUsdCompact(top * v)}
          </span>
        ))}
      </div>
      <div className="depth-axis num">
        {[-1, -0.5, 0, 0.5, 1].map((v) => (
          <span key={v}>{fmtNum(mid + far * v, asset.dp + 1)}</span>
        ))}
      </div>
    </div>
  );
}
