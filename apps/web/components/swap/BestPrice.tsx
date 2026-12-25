"use client";
import type { MarketOrder } from "@/hooks/useMarketOrder";
import type { Asset, RouteKind } from "@/lib/assets";
import { fmtAmount } from "@/lib/format";
import { Check } from "../ui/icons";

const CHAINS: Record<RouteKind, { name: string; logo: string }> = {
  stellar: { name: "Stellar", logo: "/networks/stellar.png" },
  base: { name: "Base", logo: "/networks/base.png" },
};

/** What each chain offers for this order. The first row is the one the order uses. */
export function BestPrice({ order, asset }: { order: MarketOrder; asset: Asset }) {
  const { compared, receive } = order;
  if (!compared[0]?.quote) return null;
  const missing = (Object.keys(CHAINS) as RouteKind[]).filter((r) => !compared.some((o) => o.route === r));
  return (
    <section className="best" aria-label="Prices compared">
      <div className="best-head">
        <span>Best price, picked for you</span>
        <span>After all fees</span>
      </div>
      <ul>
        {compared.map((o) => (
          <li key={o.route} data-best={o.best}>
            <Chain route={o.route} text={o.quote?.via.replace(/ on Base$/, "") ?? o.note ?? ""} />
            {o.quote && (
              <span className="best-out">
                <span className="num">
                  {fmtAmount(o.quote.received)} {receive.code}
                </span>
                {o.best ? (
                  <span className="best-tag">
                    <Check size={11} /> Best
                  </span>
                ) : (
                  <span className="best-less num">{o.note ?? less(o.behind)}</span>
                )}
              </span>
            )}
          </li>
        ))}
        {missing.map((r) => (
          <li key={r} data-off>
            <Chain route={r} text={`No ${asset.code} market here`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const less = (behind: number | null) => (behind === null ? "" : behind < 0.005 ? "Same" : `${behind.toFixed(2)}% less`);

function Chain({ route, text }: { route: RouteKind; text: string }) {
  const c = CHAINS[route];
  return (
    <span className="best-chain">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={c.logo} alt="" width={20} height={20} data-square={route === "base"} />
      <span>
        <strong>{c.name}</strong>
        <span className="best-via">{text}</span>
      </span>
    </span>
  );
}
