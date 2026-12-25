"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLivePrice, useStreams } from "@/hooks/useLive";
import { assetOf, assetsOf, type Asset } from "@/lib/assets";
import { fmtUsd } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { TokenSelector } from "../swap/TokenSelector";
import { Empty } from "../ui/Feedback";
import { AccountPanel } from "./AccountPanel";
import { BookPanel } from "./BookPanel";
import { ChartPanel } from "./ChartPanel";
import { SpotHeader } from "./SpotHeader";
import { SpotTicket, type Picked } from "./SpotTicket";

export function SpotView({ id, limit }: { id: string; limit: boolean }) {
  const { id: n, label } = useNetwork();
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const asset = assetOf(n, id);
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

  return (
    <>
      <Market key={`${n}:${asset.id}`} asset={asset} limit={limit} onOpen={() => setPicking(true)} />
      <TokenSelector open={picking} onClose={() => setPicking(false)} assets={assets} selected={asset.id} onPick={go} />
    </>
  );
}

function Market({ asset, limit, onOpen }: { asset: Asset; limit: boolean; onOpen: () => void }) {
  const [picked, setPicked] = useState<Picked>(null);
  useStreams(asset);
  const price = useLivePrice(asset);

  useEffect(() => {
    document.title = `${price ? `${fmtUsd(price, asset.dp)} ` : ""}${asset.code} · Overseas`;
  }, [asset, price]);

  return (
    <div className="spot">
      <SpotHeader asset={asset} onOpen={onOpen} />
      <ChartPanel asset={asset} />
      <BookPanel asset={asset} onPrice={(p) => setPicked({ price: p, at: Date.now() })} />
      <SpotTicket asset={asset} startLimit={limit && asset.route === "stellar"} picked={picked} />
      <AccountPanel />
    </div>
  );
}
