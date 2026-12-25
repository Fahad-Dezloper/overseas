"use client";
import Link from "next/link";
import { useMarkets } from "@/hooks/useMarkets";
import type { Asset } from "@/lib/assets";
import { Change, Price } from "../ui/Price";
import { Sparkline } from "../ui/Sparkline";
import { TokenLogo } from "../ui/TokenLogo";

/** An asset with its price and last 24 hours. Opens the asset's page. */
export function TokenCard({ asset }: { asset: Asset }) {
  const s = useMarkets().stats[asset.id];
  return (
    <Link className="token-card" href={`/spot/${asset.id}`}>
      <span className="row">
        <TokenLogo asset={asset} size={32} />
        <span className="grow">
          <span className="strong block">{asset.code}</span>
          <span className="help block ellipsis">{asset.name}</span>
        </span>
        <span className="right">
          <Price value={s?.price} dp={asset.dp} className="block" />
          <Change pct={s?.changePct} className="help-size" />
        </span>
      </span>
      <Sparkline data={s?.spark ?? []} up={(s?.changePct ?? 0) >= 0} width={220} height={40} />
    </Link>
  );
}
