"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMarkets, useReferences } from "@/hooks/useMarkets";
import { useWallet } from "@/hooks/useWallet";
import { assetOf, assetsOf, realAsset, type Asset } from "@/lib/assets";
import { fmtUsd, fmtUsdCompact, NONE } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { TokenSelector } from "../swap/TokenSelector";
import { Empty, Skeleton } from "../ui/Feedback";
import { ChevronDown } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { AboutCard } from "./AboutCard";
import { MarketPanel } from "./MarketPanel";
import { SpotChart } from "./SpotChart";
import { SpotTicket } from "./SpotTicket";

function Header({ asset, onOpen }: { asset: Asset; onOpen: () => void }) {
  const m = useMarkets();
  const s = m.stats[asset.id];
  const reference = useReferences().data?.[realAsset(asset).id];
  return (
    <div className="spot-header">
      <button className="spot-pick" onClick={onOpen} aria-haspopup="dialog" aria-label={`${asset.name}. Change asset`}>
        <TokenLogo asset={asset} size={36} />
        <span>
          <h1>
            {asset.code}
            <span className="faint">/USDC</span>
          </h1>
          <span className="help block">{asset.name}</span>
        </span>
        <ChevronDown size={16} />
      </button>
      <div className="spot-price">
        {!s && m.loadingOf(asset) ? <Skeleton width={110} height={24} /> : <Price value={s?.price} dp={asset.dp} />}
      </div>
      <dl className="spot-stats">
        <div>
          <dt>24h change</dt>
          <dd>
            <Change pct={s?.changePct} />
          </dd>
        </div>
        {!asset.test && (
          <div>
            <dt>24h volume</dt>
            <dd className="num">{typeof s?.volume === "number" ? fmtUsdCompact(s.volume) : NONE}</dd>
          </div>
        )}
        {reference && (
          <div>
            <dt>Chainlink price</dt>
            <dd className="num">{fmtUsd(reference.price, asset.dp)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export function SpotView({ id, limit }: { id: string; limit: boolean }) {
  const { id: n, label } = useNetwork();
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  /** Price chosen in the order book, handed to the limit form. */
  const [picked, setPicked] = useState<{ price: string; at: number } | null>(null);
  const asset = assetOf(n, id);
  const price = useMarkets().stats[asset?.id ?? ""]?.price;

  useEffect(() => {
    if (asset) document.title = `${price ? `${fmtUsd(price, asset.dp)} ` : ""}${asset.code} · Overseas`;
  }, [asset, price]);

  const w = useWallet();
  const go = (a: Asset) => router.push(`/spot/${a.id}`);
  const assets = assetsOf(n);

  if (!asset || asset.id === "USDC") {
    return (
      <div className="page">
        <div className="panel">
          <Empty title={`This asset is not listed on ${label}`}>
            <button className="btn accent" onClick={() => setPicking(true)}>
              Choose another asset
            </button>
          </Empty>
        </div>
        <TokenSelector open={picking} onClose={() => setPicking(false)} assets={assets} onPick={go} />
      </div>
    );
  }

  const onStellar = asset.route === "stellar";
  return (
    <div className="spot">
      <div className="s-head">
        <Header asset={asset} onOpen={() => setPicking(true)} />
      </div>
      <div className="s-chart">
        <SpotChart key={`${n}:${asset.id}`} asset={asset} />
      </div>
      <div className="s-side">
        <SpotTicket key={`${n}:${asset.id}`} asset={asset} startLimit={limit && onStellar} picked={picked} />
        <AboutCard asset={asset} />
      </div>
      <div className="s-market">
        <MarketPanel key={`${n}:${asset.id}`} asset={asset} address={w.address} onPrice={(p) => setPicked({ price: p, at: Date.now() })} />
      </div>
      <TokenSelector open={picking} onClose={() => setPicking(false)} assets={assets} selected={asset.id} onPick={go} />
    </div>
  );
}
