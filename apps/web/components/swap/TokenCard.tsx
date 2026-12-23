"use client";
import Link from "next/link";
import { useMarkets } from "@/hooks/useMarkets";
import type { Asset } from "@/lib/assets";
import { explorer } from "@/lib/config";
import { useNetwork } from "@/lib/network";
import { External } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { Sparkline } from "../ui/Sparkline";
import { TokenLogo } from "../ui/TokenLogo";

/** One side of the swap with its price and last 24 hours. Opens the asset's page. */
export function TokenCard({ asset }: { asset: Asset }) {
  const net = useNetwork();
  const s = useMarkets().stats[asset.id];
  const cash = asset.id === "USDC";
  const body = (
    <>
      <span className="row">
        <TokenLogo asset={asset} size={32} />
        <span className="grow">
          <span className="strong block">{asset.code}</span>
          <span className="help block ellipsis">{asset.name}</span>
        </span>
        <span className="right">
          <Price value={cash ? 1 : s?.price} dp={cash ? 2 : asset.dp} className="block" />
          {!cash && <Change pct={s?.changePct} className="help-size" />}
        </span>
      </span>
      {cash ? <span className="token-card-note">Digital dollar issued by Circle, counted as $1 here</span> : <Sparkline data={s?.spark ?? []} up={(s?.changePct ?? 0) >= 0} width={220} height={40} />}
      <span className="token-card-open">
        {cash ? "Open in explorer" : "Open page"} <External size={12} />
      </span>
    </>
  );
  return cash ? (
    <a className="token-card" href={explorer.asset(net.id, asset.stellar!.code, asset.stellar!.issuer!)} target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    <Link className="token-card" href={`/spot/${asset.id}`}>
      {body}
    </Link>
  );
}
