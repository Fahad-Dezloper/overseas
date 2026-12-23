"use client";
import Link from "next/link";
import { useMarkets } from "@/hooks/useMarkets";
import { assetsOf, type Asset } from "@/lib/assets";
import { useNetwork } from "@/lib/network";
import { Empty, Skeleton } from "../ui/Feedback";
import { Change, Price } from "../ui/Price";
import { Sparkline } from "../ui/Sparkline";
import { TokenLogo } from "../ui/TokenLogo";

/** Everything on offer with its live price. Choosing a row fills the swap card. */
export function MarketList({ selected, onPick }: { selected: string; onPick: (a: Asset) => void }) {
  const net = useNetwork();
  const m = useMarkets();
  const assets = assetsOf(net.id);
  const nothing = m.error && assets.every((a) => !m.stats[a.id]);
  return (
    <section className="market-list" aria-labelledby="markets-title">
      <div className="row between list-head">
        <h2 id="markets-title">Markets</h2>
        <span className="help">Last 24 hours</span>
      </div>
      {nothing ? (
        <Empty title="Prices could not be loaded" error onRetry={() => void m.refetch()}>
          {m.error?.message}
        </Empty>
      ) : (
        assets.map((a) => {
          const s = m.stats[a.id];
          const wait = !s && m.loadingOf(a);
          return (
            <div key={a.id} className="market-row" data-selected={a.id === selected}>
              <button className="market-pick" onClick={() => onPick(a)} aria-label={`Buy ${a.name}`}>
                <TokenLogo asset={a} size={36} />
                <span className="grow">
                  <span className="strong">
                    {a.name}
                    {a.test && a.route === "base" && <span className="tag">Test</span>}
                  </span>
                  <span className="help block">
                    {a.code} on {a.route === "base" ? "Base" : "Stellar"}
                  </span>
                </span>
                <span className="show-sm">
                  <Sparkline data={s?.spark ?? []} up={(s?.changePct ?? 0) >= 0} />
                </span>
                <span className="right market-num">
                  {wait ? (
                    <Skeleton width={64} />
                  ) : (
                    <>
                      <Price value={s?.price} dp={a.dp} className="strong" />
                      <Change pct={s?.changePct} className="help-size" />
                    </>
                  )}
                </span>
              </button>
              <Link className="btn sm show-sm" href={`/spot/${a.id}`} aria-label={`Open the ${a.name} chart`}>
                Chart
              </Link>
            </div>
          );
        })
      )}
    </section>
  );
}
