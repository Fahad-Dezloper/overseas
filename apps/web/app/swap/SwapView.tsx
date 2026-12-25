"use client";
import Link from "next/link";
import { useState } from "react";
import { SwapForm, type Pair } from "@/components/swap/SwapForm";
import { Change, Price } from "@/components/ui/Price";
import { Sparkline } from "@/components/ui/Sparkline";
import { TokenLogo } from "@/components/ui/TokenLogo";
import { useMarkets } from "@/hooks/useMarkets";
import { assetOf, assetsOf, type Asset } from "@/lib/assets";
import type { NetworkId } from "@/lib/config";
import { useNetwork } from "@/lib/network";

/** The asset shown after a network change: the same one, else the other gold token, else the first that trades. */
function resolve(n: NetworkId, id: string): Asset {
  const twin = id === "GOLD" ? "PAXG" : id === "PAXG" ? "GOLD" : id;
  return assetOf(n, id) ?? assetOf(n, twin) ?? assetsOf(n).find((a) => a.route === "stellar")!;
}

/** The traded asset with its price and last 24 hours, above the card. */
function Traded({ asset }: { asset: Asset }) {
  const s = useMarkets().stats[asset.id];
  return (
    <Link className="traded" href={`/spot/${asset.id}`} aria-label={`${asset.name}. Open its page`}>
      <TokenLogo asset={asset} size={36} />
      <span className="grow">
        <span className="strong block">{asset.code}</span>
        <span className="help block ellipsis">{asset.name}</span>
      </span>
      <Sparkline data={s?.spark ?? []} up={(s?.changePct ?? 0) >= 0} width={120} height={34} />
      <span className="right">
        <Price value={s?.price} dp={asset.dp} className="block traded-price" />
        <Change pct={s?.changePct} className="help-size" />
      </span>
    </Link>
  );
}

export function SwapView() {
  const { id: n } = useNetwork();
  const [pair, setPair] = useState<Pair>({ side: "buy", assetId: "PAXG" });
  const asset = resolve(n, pair.assetId);

  return (
    <div className="swap-page">
      <h1 className="sr-only">Swap</h1>
      <div className="swap-column">
        <Traded asset={asset} />
        <section className="swap-card" aria-label="Swap">
          <SwapForm
            asset={asset}
            side={pair.side}
            onPair={setPair}
            wheels
            tabs={
              <div className="tabs pills">
                <button aria-pressed>Market</button>
                <Link href={`/spot/${asset.route === "stellar" ? asset.id : "EURC"}?type=limit`}>Limit</Link>
              </div>
            }
          />
        </section>
      </div>
    </div>
  );
}
