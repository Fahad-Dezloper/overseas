"use client";
import { useEffect, useState } from "react";
import { useMarketOrder } from "@/hooks/useMarketOrder";
import { useBook } from "@/hooks/useMarkets";
import { revalidate } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { fromUnits, isAmountInput, normaliseAmount, SCALE, toUnits } from "@/lib/amount";
import { USDC, type Asset } from "@/lib/assets";
import { placeLimit } from "@/lib/chain/stellar";
import { isWrongNetwork, refreshNetwork } from "@/lib/chain/wallet";
import { ordersEnabled } from "@/lib/config";
import { fmtAmount, fmtNum, fmtPct } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { setNetwork, useNetwork } from "@/lib/network";
import { limitCheck } from "@/lib/trade/limit";
import { walletProblem, type Side } from "@/lib/trade/rules";
import { QuickAmounts } from "../swap/AmountBox";
import { OrderAction } from "../swap/OrderAction";
import { OrderDetails } from "../swap/OrderDetails";
import { Note } from "../ui/Feedback";
import { AccountSetup } from "../wallet/AccountSetup";
import { useConnect } from "../wallet/useConnect";

function Field({ label, unit, value, onChange, invalid }: { label: string; unit: string; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  return (
    <label className={`field${invalid ? " invalid" : ""}`}>
      <span className="field-label">{label}</span>
      <input
        className="num"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.0"
        aria-invalid={invalid}
        value={value}
        onChange={(e) => {
          const v = normaliseAmount(e.target.value);
          if (isAmountInput(v)) onChange(v);
        }}
      />
      <span className="unit">{unit}</span>
    </label>
  );
}

function MarketForm({ asset, side }: { asset: Asset; side: Side }) {
  const [amount, setAmount] = useState("");
  const order = useMarketOrder({ asset, side, amount, onDone: () => setAmount("") });
  return (
    <>
      <div className="row between help">
        <span>You pay</span>
        {order.balance !== undefined && (
          <span className="num">
            Balance {fmtAmount(Number(order.balance))} {order.pay.code}
          </span>
        )}
      </div>
      <Field label="Amount" unit={order.pay.code} value={amount} onChange={setAmount} invalid={order.issue === "balance"} />
      {order.balance !== undefined && <QuickAmounts balance={order.balance} onPick={setAmount} />}
      <div className="receive">
        <span className="help">You receive</span>
        <span className={`num strong${order.loading ? " refreshing" : ""}`}>
          {order.quote ? fmtAmount(order.quote.received) : "0.0"} {order.receive.code}
        </span>
      </div>
      <OrderDetails order={order} asset={asset} side={side} />
      <OrderAction order={order} asset={asset} side={side} />
    </>
  );
}

function LimitForm({ asset, side, picked }: { asset: Asset; side: Side; picked: { price: string; at: number } | null }) {
  const { id: n } = useNetwork();
  const w = useWallet();
  const connect = useConnect();
  const account = useAccount(w.address);
  const book = useBook(asset).data;
  const [price, setPrice] = useState(picked?.price ?? "");
  const [size, setSize] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (picked) setPrice(picked.price);
  }, [picked]);

  const buy = side === "buy";
  const pay = buy ? USDC[n] : asset;
  const receive = buy ? asset : USDC[n];
  const p = toUnits(price) ?? 0n;
  const s = toUnits(size) ?? 0n;
  const total = (p * s) / SCALE;
  const check = limitCheck({ side, price: Number(price), best: (buy ? book?.asks : book?.bids)?.[0]?.price ?? null, mid: book?.mid ?? null, totalUsdc: Number(fromUnits(total)), asset });
  const balance = account.data ? (balanceOf(account.data, pay)?.available ?? "0") : undefined;
  // An open order takes one reserve entry, and a first purchase one more for the trustline.
  const issue =
    account.data &&
    walletProblem(
      { exists: account.data.exists, available: Number(balance), spendableXlm: Number(account.data.balances.find((b) => !b.issuer)?.available ?? 0), canReceive: !!balanceOf(account.data, receive) },
      Number(buy ? fromUnits(total) : size || 0),
      balanceOf(account.data, receive) ? 1 : 2,
    );

  const pickShare = (v: string) => {
    if (!buy) return setSize(v);
    const units = toUnits(v);
    if (units && p > 0n) setSize(fromUnits((units * SCALE) / p));
  };
  const setAway = (pct: number) => book?.mid && setPrice((book.mid * (1 + (buy ? -pct : pct) / 100)).toFixed(asset.dp + 1).replace(/\.?0+$/, ""));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await placeLimit(n, asset, side, fromUnits(s), fromUnits(p));
    setBusy(false);
    if (r.ok) setSize("");
    else setError(r.error);
    for (const k of [`offers:${n}`, `account:${n}`, `book:${n}`, `history:${n}`]) revalidate(k);
  };

  const cta: { label: string; onClick?: () => void; soft?: boolean } = busy
    ? { label: "Waiting for your wallet…" }
    : !ordersEnabled(n)
      ? { label: "Try it on testnet", soft: true, onClick: () => setNetwork("testnet") }
      : w.status !== "connected"
        ? { label: "Connect wallet", onClick: () => void connect() }
        : isWrongNetwork(w, n)
          ? { label: "Check my wallet network again", soft: true, onClick: () => void refreshNetwork() }
          : issue === "unfunded"
            ? { label: "Your account needs XLM first" }
            : p <= 0n
              ? { label: "Enter a price" }
              : s <= 0n
                ? { label: "Enter an amount" }
                : issue === "balance"
                  ? { label: `Not enough ${pay.code}` }
                  : issue === "no-xlm"
                    ? { label: "Not enough XLM" }
                    : check?.level === "block"
                      ? { label: "Change the order" }
                      : { label: `Place ${side} order`, onClick: () => void submit() };

  return (
    <>
      <div className="row between help">
        <span>{buy ? "Highest price you pay" : "Lowest price you accept"}</span>
        {book?.mid && (
          <button className="link num" onClick={() => setAway(0)}>
            Market {fmtNum(book.mid, asset.dp + 1)}
          </button>
        )}
      </div>
      <Field label="Price" unit="USDC" value={price} onChange={setPrice} />
      <div className="quick" role="group" aria-label="Distance from the market price">
        {[0.5, 1, 2, 5].map((d) => (
          <button key={d} disabled={!book?.mid} onClick={() => setAway(d)}>
            {fmtPct(buy ? -d : d, d < 1 ? 1 : 0, true)}
          </button>
        ))}
      </div>
      <Field label="Amount" unit={asset.code} value={size} onChange={setSize} invalid={issue === "balance"} />
      {balance !== undefined && <QuickAmounts balance={buy && p <= 0n ? undefined : balance} onPick={pickShare} />}
      <div className="stack-xs">
        <div className="kv">
          <span>Total</span>
          <span className="num">{fmtAmount(Number(fromUnits(total)))} USDC</span>
        </div>
        {balance !== undefined && (
          <div className="kv">
            <span>Available</span>
            <span className="num">
              {fmtAmount(Number(balance))} {pay.code}
            </span>
          </div>
        )}
        <div className="kv">
          <span>OrbitFX fee</span>
          <span>Free</span>
        </div>
      </div>
      {check && <Note tone={check.level === "block" ? "bad" : "warn"}>{check.text}</Note>}
      {issue === "no-xlm" && <Note tone="warn">Stellar locks 0.5 XLM for each open order and each new asset. You get it back when the order closes.</Note>}
      <button className={`btn cta ${cta.soft ? "soft" : "accent"}`} disabled={!cta.onClick} aria-busy={busy} onClick={cta.onClick}>
        {busy && <span className="spinner" />}
        {cta.label}
      </button>
      {!ordersEnabled(n) && <p className="help center">Live mainnet prices. Real orders are switched off in this version.</p>}
      {error && <Note tone="bad">{error}</Note>}
      <p className="help">Your order waits in Stellar&apos;s public order book until someone fills it or you cancel it.</p>
      <AccountSetup compact />
    </>
  );
}

export function SpotTicket({ asset, startLimit, picked }: { asset: Asset; startLimit: boolean; picked: { price: string; at: number } | null }) {
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<"market" | "limit">(startLimit ? "limit" : "market");
  const limits = asset.route === "stellar";

  useEffect(() => {
    if (picked && limits) setType("limit");
  }, [picked, limits]);

  return (
    <section className="panel ticket" aria-label="Order">
      <div className="seg side" role="group" aria-label="Buy or sell">
        <button data-side="buy" aria-pressed={side === "buy"} onClick={() => setSide("buy")}>
          Buy
        </button>
        <button data-side="sell" aria-pressed={side === "sell"} onClick={() => setSide("sell")}>
          Sell
        </button>
      </div>
      {limits && (
        <div className="tabs line" role="group" aria-label="Order type">
          <button aria-pressed={type === "market"} onClick={() => setType("market")}>
            Market
          </button>
          <button aria-pressed={type === "limit"} onClick={() => setType("limit")}>
            Limit
          </button>
        </div>
      )}
      {type === "market" ? <MarketForm key={side} asset={asset} side={side} /> : <LimitForm key={side} asset={asset} side={side} picked={picked} />}
    </section>
  );
}
