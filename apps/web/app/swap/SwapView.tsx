"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AmountBox } from "@/components/swap/AmountBox";
import { MarketList } from "@/components/swap/MarketList";
import { OrderAction } from "@/components/swap/OrderAction";
import { OrderDetails } from "@/components/swap/OrderDetails";
import { TokenSelector } from "@/components/swap/TokenSelector";
import { FlipIcon, Refresh, Sliders } from "@/components/ui/icons";
import { SettingsModal } from "@/components/shell/SettingsModal";
import { useMarketOrder, useRemoteHoldings } from "@/hooks/useMarketOrder";
import { useMarkets } from "@/hooks/useMarkets";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { assetOf, assetsOf, USDC, type Asset } from "@/lib/assets";
import type { NetworkId } from "@/lib/config";
import { fmtAmount } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { choosePair, type Side } from "@/lib/trade/rules";

/** The asset shown after a network change: the same one, else the other gold token, else the first that trades. */
function resolve(n: NetworkId, id: string): Asset {
  const twin = id === "GOLD" ? "PAXG" : id === "PAXG" ? "GOLD" : id;
  return assetOf(n, id) ?? assetOf(n, twin) ?? assetsOf(n).find((a) => a.route === "stellar")!;
}

/** Plain digits for the input when a result becomes the next amount. */
const asInput = (v: number) => (v >= 1000 ? v.toFixed(2) : v.toFixed(v >= 1 ? 4 : 7)).replace(/\.?0+$/, "");

export function SwapView() {
  const { id: n } = useNetwork();
  const w = useWallet();
  const account = useAccount(w.address);
  const holdings = useRemoteHoldings(w.address);
  const { stats } = useMarkets();
  const [pair, setPair] = useState<{ side: Side; assetId: string }>({ side: "buy", assetId: "PAXG" });
  const [amount, setAmount] = useState("");
  const [picking, setPicking] = useState<"pay" | "receive" | null>(null);
  const [settings, setSettings] = useState(false);
  const [turns, setTurns] = useState(0);

  const { side } = pair;
  const asset = resolve(n, pair.assetId);
  const order = useMarketOrder({ asset, side, amount, onDone: () => setAmount("") });
  const { quote, pay, receive, price } = order;
  const price$ = (a: Asset) => (a.id === "USDC" ? 1 : (stats[a.id]?.price ?? null));
  const usdOf = (a: Asset, v: number) => {
    const p = price$(a);
    return p === null || !(v > 0) ? null : v * p;
  };

  // Without a quote from the Base route the box shows what the market price implies, marked as an estimate.
  const estimate = order.closed && !quote && price && Number(amount) > 0 ? (side === "buy" ? Number(amount) / price : Number(amount) * price) : null;
  const out = quote?.received ?? estimate ?? undefined;

  const flip = () => {
    setTurns((t) => t + 1);
    if (out) setAmount(asInput(out));
    setPair({ side: side === "buy" ? "sell" : "buy", assetId: asset.id });
  };
  const pick = (a: Asset) => {
    if (!picking) return;
    const next = choosePair({ side, assetId: asset.id }, picking, a.id);
    if (next.side !== side || next.assetId !== asset.id) setAmount(next.side === "buy" && side === "buy" ? amount : "");
    setPair(next);
  };
  const balanceFor = useMemo(() => {
    if (!w.address || !account.data) return undefined;
    return (a: Asset) => (a.route === "base" ? holdings.data?.find((h) => h.assetId === a.id)?.amount : (balanceOf(account.data, a)?.available ?? "0"));
  }, [w.address, account.data, holdings.data]);

  return (
    <div className="swap-page">
      <h1 className="sr-only">Swap</h1>
      <section className="swap-card" aria-label="Swap">
        <div className="card-head">
          <div className="tabs pills">
            <button aria-pressed>Market</button>
            <Link href={`/spot/${asset.route === "stellar" ? asset.id : "EURC"}?type=limit`}>Limit</Link>
          </div>
          <div className="row tight">
            {quote && (
              <button className="icon-btn" aria-label="Refresh the price" onClick={() => void order.refetch()}>
                <Refresh size={16} />
              </button>
            )}
            <button className="icon-btn" aria-label="Swap settings" onClick={() => setSettings(true)}>
              <Sliders size={17} />
            </button>
          </div>
        </div>

        <div className="amounts">
          <div className="amounts-pair" key={turns} data-flipped={turns > 0}>
            <AmountBox label="You pay" asset={pay} onOpen={() => setPicking("pay")} usd={usdOf(pay, Number(amount))} balance={order.balance} value={amount} onChange={setAmount} invalid={order.issue === "balance"} />
            <AmountBox
              label={estimate ? "You receive, estimate before fees" : "You receive"}
              asset={receive}
              onOpen={() => setPicking("receive")}
              usd={usdOf(receive, out ?? NaN)}
              value={out ? fmtAmount(out) : ""}
              loading={order.loading}
            />
          </div>
          <button className="flip" aria-label="Switch what you pay and receive" onClick={flip}>
            <FlipIcon size={16} style={{ transform: `rotate(${turns * 180}deg)` }} />
          </button>
        </div>

        <OrderDetails order={order} asset={asset} side={side} />
        <OrderAction order={order} asset={asset} side={side} />
      </section>

      <MarketList selected={asset.id} onPick={(a) => (setPair({ side: "buy", assetId: a.id }), side === "sell" && setAmount(""), window.scrollTo({ top: 0, behavior: "smooth" }))} />

      <TokenSelector
        open={picking !== null}
        onClose={() => setPicking(null)}
        assets={[USDC[n], ...assetsOf(n)]}
        selected={picking === "pay" ? pay.id : receive.id}
        balanceOf={balanceFor}
        onPick={pick}
      />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
