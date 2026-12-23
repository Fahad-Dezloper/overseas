"use client";
import Link from "next/link";
import { useState } from "react";
import { History } from "@/components/portfolio/History";
import { SpotChart } from "@/components/spot/SpotChart";
import { BaseOrders } from "@/components/swap/BaseOrders";
import { SwapForm, type Pair } from "@/components/swap/SwapForm";
import { TokenCard } from "@/components/swap/TokenCard";
import { Eye, EyeOff } from "@/components/ui/icons";
import { useConnect } from "@/components/wallet/useConnect";
import { useWallet } from "@/hooks/useWallet";
import { assetOf, assetsOf, USDC, type Asset } from "@/lib/assets";
import type { NetworkId } from "@/lib/config";
import { useNetwork } from "@/lib/network";

/** The asset shown after a network change: the same one, else the other gold token, else the first that trades. */
function resolve(n: NetworkId, id: string): Asset {
  const twin = id === "GOLD" ? "PAXG" : id === "PAXG" ? "GOLD" : id;
  return assetOf(n, id) ?? assetOf(n, twin) ?? assetsOf(n).find((a) => a.route === "stellar")!;
}

export function SwapView() {
  const { id: n } = useNetwork();
  const w = useWallet();
  const connect = useConnect();
  const [pair, setPair] = useState<Pair>({ side: "buy", assetId: "PAXG" });
  const [chart, setChart] = useState(false);
  const [history, setHistory] = useState(true);
  const asset = resolve(n, pair.assetId);
  const cards = pair.side === "buy" ? [USDC[n], asset] : [asset, USDC[n]];

  return (
    <div className="swap-page" data-chart={chart}>
      <h1 className="sr-only">Swap</h1>
      {chart && (
        <div className="swap-chart">
          <SpotChart key={`${n}:${asset.id}`} asset={asset} />
        </div>
      )}
      <div className="swap-column">
        <section className="swap-card" aria-label="Swap">
          <SwapForm
            asset={asset}
            side={pair.side}
            onPair={setPair}
            tabs={
              <div className="tabs pills">
                <button aria-pressed>Market</button>
                <Link href={`/spot/${asset.route === "stellar" ? asset.id : "EURC"}?type=limit`}>Limit</Link>
              </div>
            }
          />
        </section>
        <div className="row show-row">
          <button className="btn sm" aria-pressed={chart} onClick={() => setChart((v) => !v)}>
            {chart ? "Hide chart" : "Show chart"} {chart ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button className="btn sm" aria-pressed={history} onClick={() => setHistory((v) => !v)}>
            {history ? "Hide history" : "Show history"} {history ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        <div className="token-cards">
          {cards.map((a) => (
            <TokenCard key={a.id} asset={a} />
          ))}
        </div>
        {history &&
          (w.address ? (
            <>
              <BaseOrders address={w.address} />
              <History address={w.address} />
            </>
          ) : (
            <div className="connect-panel">
              <p>Your history shows here</p>
              <button className="btn soft" disabled={w.status === "connecting"} onClick={() => void connect()}>
                Connect
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}
