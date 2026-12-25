"use client";
/** The two amount boxes, quote and main button of a market order. Used by the Swap page and the Spot ticket. */
import { useMemo, useState } from "react";
import { useMarketOrder, useRemoteHoldings } from "@/hooks/useMarketOrder";
import { useMarkets } from "@/hooks/useMarkets";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { assetsOf, USDC, type Asset } from "@/lib/assets";
import { fmtAmount } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { choosePair, type Side } from "@/lib/trade/rules";
import { SettingsModal } from "../shell/SettingsModal";
import { Refresh, Sliders } from "../ui/icons";
import { AmountBox, AmountPair } from "./AmountBox";
import { BestPrice } from "./BestPrice";
import { OrderAction } from "./OrderAction";
import { OrderDetails } from "./OrderDetails";
import { TokenSelector } from "./TokenSelector";

export interface Pair {
  side: Side;
  assetId: string;
}

/** Plain digits for the input when a result becomes the next amount. */
const asInput = (v: number) => (v >= 1000 ? v.toFixed(2) : v.toFixed(v >= 1 ? 4 : 7)).replace(/\.?0+$/, "");

export function SwapForm({ asset, side, onPair, tabs }: { asset: Asset; side: Side; onPair: (p: Pair) => void; tabs: React.ReactNode }) {
  const { id: n } = useNetwork();
  const w = useWallet();
  const account = useAccount(w.address);
  const holdings = useRemoteHoldings(w.address);
  const { stats } = useMarkets();
  const [amount, setAmount] = useState("");
  const [picking, setPicking] = useState<"pay" | "receive" | null>(null);
  const [settings, setSettings] = useState(false);

  const order = useMarketOrder({ asset, side, amount, onDone: () => setAmount("") });
  const { quote, pay, receive, price } = order;
  const usdOf = (a: Asset, v: number) => {
    const p = a.id === "USDC" ? 1 : (stats[a.id]?.price ?? null);
    return p === null || !(v > 0) ? null : v * p;
  };

  // Without a quote from the Base route the box shows what the market price implies, marked as an estimate.
  const estimate = order.closed && !quote && price && Number(amount) > 0 ? (side === "buy" ? Number(amount) / price : Number(amount) * price) : null;
  const out = quote?.received ?? estimate ?? undefined;

  const flip = () => {
    if (out) setAmount(asInput(out));
    onPair({ side: side === "buy" ? "sell" : "buy", assetId: asset.id });
  };
  const pick = (a: Asset) => {
    if (!picking) return;
    const next = choosePair({ side, assetId: asset.id }, picking, a.id);
    if (next.side !== side || next.assetId !== asset.id) setAmount(next.side === "buy" && side === "buy" ? amount : "");
    onPair(next);
  };
  const balanceFor = useMemo(() => {
    if (!w.address || !account.data) return undefined;
    return (a: Asset) => {
      const base = holdings.data?.find((h) => h.assetId === a.id)?.amount;
      if (a.route === "base") return base;
      const stellar = balanceOf(account.data, a)?.available ?? "0";
      return a.base && base ? String(Number(stellar) + Number(base)) : stellar;
    };
  }, [w.address, account.data, holdings.data]);

  return (
    <>
      <div className="card-head">
        {tabs}
        <div className="row tight">
          {quote && (
            <button className="icon-btn" aria-label="Refresh the price" onClick={() => void order.refetch()}>
              <Refresh size={16} />
            </button>
          )}
          <button className="icon-btn" aria-label="Swap settings" onClick={() => setSettings(true)}>
            <Sliders size={18} />
          </button>
        </div>
      </div>
      <AmountPair onFlip={flip}>
        <AmountBox label="You pay" asset={pay} onOpen={() => setPicking("pay")} usd={usdOf(pay, Number(amount))} balance={order.balance} value={amount} onChange={setAmount} invalid={order.issue === "balance"} />
        <AmountBox
          label={estimate ? "You receive, estimate before fees" : "You receive"}
          asset={receive}
          onOpen={() => setPicking("receive")}
          usd={usdOf(receive, out ?? NaN)}
          value={out ? fmtAmount(out) : ""}
          loading={order.loading}
        />
      </AmountPair>
      <BestPrice order={order} asset={asset} />
      <OrderDetails order={order} asset={asset} side={side} />
      <OrderAction order={order} asset={asset} />
      <TokenSelector
        open={picking !== null}
        onClose={() => setPicking(null)}
        assets={[USDC[n], ...assetsOf(n)]}
        selected={picking === "pay" ? pay.id : receive.id}
        balanceOf={balanceFor}
        onPick={pick}
      />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </>
  );
}
