"use client";
import { useState } from "react";
import { useQuery } from "@/hooks/useQuery";
import { explorer, NETWORKS } from "@/lib/config";
import { fmtAgo, fmtAmount } from "@/lib/format";
import { fetchOperations } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { describeOperation, type HistoryItem } from "@/lib/trade/orders";
import { Empty, Skeleton } from "../ui/Feedback";
import { External } from "../ui/icons";

const PAGE = 12;

/** Everything the account did on Stellar, newest first. */
export function History({ address }: { address: string }) {
  const { id: n } = useNetwork();
  const [shown, setShown] = useState(PAGE);
  const q = useQuery<HistoryItem[]>(`history:${n}:${address}`, async () => (await fetchOperations(n, address)).map((o) => describeOperation(n, address, o)), { refreshMs: 30_000 });
  return (
    <section className="panel" aria-labelledby="history">
      <div className="panel-head">
        <h2 id="history">History</h2>
        <span className="help">On Stellar {NETWORKS[n].label.toLowerCase()}</span>
      </div>
      {!q.data ? (
        q.error ? (
          <Empty title="History could not be loaded" error onRetry={() => void q.refetch()}>
            {q.error.message}
          </Empty>
        ) : (
          <div className="stack pad">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} width="100%" height={28} />
            ))}
          </div>
        )
      ) : q.data.length === 0 ? (
        <Empty title="No activity yet" />
      ) : (
        <>
          <ul className="history">
            {q.data.slice(0, shown).map((h) => (
              <li key={h.id}>
                <span className="grow">
                  <span className="strong block">
                    {h.title}
                    {!h.ok && <span className="tag bad">Failed</span>}
                  </span>
                  <span className="help">{fmtAgo(h.time)}</span>
                </span>
                <span className="right num">
                  {h.in && (
                    <span className="up block">
                      +{fmtAmount(h.in.amount)} {h.in.code}
                    </span>
                  )}
                  {h.out && (
                    <span className={`block ${h.in ? "help" : ""}`}>
                      -{fmtAmount(h.out.amount)} {h.out.code}
                    </span>
                  )}
                </span>
                <a className="icon-btn" href={explorer.tx(n, h.hash)} target="_blank" rel="noreferrer" aria-label={`View ${h.title.toLowerCase()} in the explorer`}>
                  <External size={14} />
                </a>
              </li>
            ))}
          </ul>
          {q.data.length > shown && (
            <button className="btn ghost block" onClick={() => setShown((s) => s + PAGE)}>
              Show more
            </button>
          )}
        </>
      )}
    </section>
  );
}
