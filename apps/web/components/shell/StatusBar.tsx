"use client";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useNow } from "@/hooks/useNow";
import { useQuery } from "@/hooks/useQuery";
import { api, type ApiHealthStatus } from "@/lib/api";
import { CONTRACTS, DATA_SOURCE, explorer, ROUND_SECONDS } from "@/lib/config";
import { fmtDuration, shortAddr } from "@/lib/format";
import { nextRound } from "@/lib/hours";
import { feedStatus } from "@/lib/live";

export function StatusBar() {
  const now = useNow();
  const health = useQuery<ApiHealthStatus>("health", () => api.health(), { refreshMs: 30_000 });
  const status = useSyncExternalStore(feedStatus.subscribe, feedStatus.get, () => "connecting" as const);
  const h = health.data;
  const next = now ? nextRound(now, ROUND_SECONDS) - now : NaN;
  if (usePathname().startsWith("/pro")) return <footer className="statusbar">Market data from Hyperliquid&apos;s public API</footer>;
  return (
    <footer className="statusbar">
      <span>
        Next oracle round <span className="num muted">{now ? fmtDuration(next) : "—"}</span>
      </span>
      {DATA_SOURCE === "live" && (
        <>
          <span className="hide-sm">
            API {health.error ? <span className="down">unreachable</span> : h ? (h.ok ? <span className="up">ok</span> : <span className="warn">degraded</span>) : "…"}
          </span>
          {h?.indexer.latestLedger ? (
            <span className="hide-sm num">
              Ledger {h.indexer.latestLedger.toLocaleString()}
              {h.indexer.lagLedgers ? ` (indexer −${h.indexer.lagLedgers})` : ""}
            </span>
          ) : null}
          <span className="hide-sm">Feed {status}</span>
        </>
      )}
      <span style={{ marginLeft: "auto" }}>
        Exchange{" "}
        <a className="mono" href={explorer.contract(CONTRACTS.exchange)} target="_blank" rel="noreferrer">
          {shortAddr(CONTRACTS.exchange, 5)}
        </a>
      </span>
    </footer>
  );
}
