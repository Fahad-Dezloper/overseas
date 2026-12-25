"use client";
import { useEffect, useState } from "react";
import { useLivePrice } from "@/hooks/useLive";
import { useMarketOrder } from "@/hooks/useMarketOrder";
import { useBook } from "@/hooks/useMarkets";
import { revalidate } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { fromUnits, isAmountInput, normaliseAmount, portion, SCALE, toUnits } from "@/lib/amount";
import { USDC, type Asset } from "@/lib/assets";
import { placeLimit } from "@/lib/chain/stellar";
import { isWrongNetwork, refreshNetwork } from "@/lib/chain/wallet";
import { ordersEnabled } from "@/lib/config";
import { fmtAmount, fmtPct, fmtUsd, NONE } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { setNetwork, useNetwork } from "@/lib/network";
import { limitCheck, limitSize } from "@/lib/trade/limit";
import { walletProblem, type Side } from "@/lib/trade/rules";
import { BestPrice } from "../swap/BestPrice";
import { OrderAction } from "../swap/OrderAction";
import { OrderDetails } from "../swap/OrderDetails";
import { Note } from "../ui/Feedback";
import { TokenLogo } from "../ui/TokenLogo";
import { AccountSetup } from "../wallet/AccountSetup";
import { useConnect } from "../wallet/useConnect";

/** Price chosen in the order book. */
export type Picked = { price: string; at: number } | null;

const plain = (v: number, dp: number) => v.toFixed(dp).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

function Field({ label, asset, value, onChange, invalid, extra }: { label: string; asset: Asset; value: string; onChange: (v: string) => void; invalid?: boolean; extra?: React.ReactNode }) {
  return (
    <div className="ticket-field">
      <div className="row between help">
        <span>{label}</span>
        {extra}
      </div>
      <label className={invalid ? "invalid" : ""}>
        <input
          className="num"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-label={`${label} in ${asset.code}`}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => {
            const v = normaliseAmount(e.target.value);
            if (isAmountInput(v)) onChange(v);
          }}
        />
        <span>{asset.code}</span>
        <TokenLogo asset={asset} size={22} badge={false} />
      </label>
    </div>
  );
}

/** Part of the balance to use, by dragging. */
function Share({ balance, value, onChange }: { balance?: string; value: string; onChange: (v: string) => void }) {
  const all = Number(balance ?? 0);
  const pct = all > 0 ? Math.min(100, Math.round((Number(value || 0) / all) * 100)) : 0;
  return (
    <div className="share">
      <input type="range" min={0} max={100} step={1} value={pct} disabled={!(all > 0)} aria-label="Part of your balance" aria-valuetext={`${pct}%`} style={{ "--at": `${pct}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value) ? portion(balance!, Number(e.target.value)) : "")} />
      <div className="share-marks">
        {[0, 25, 50, 75, 100].map((p) => (
          <button key={p} className="num" disabled={!(all > 0)} onClick={() => onChange(p ? portion(balance!, p) : "")}>
            {p}%
          </button>
        ))}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <span className="num">{children}</span>
    </div>
  );
}

const Available = ({ balance, asset }: { balance?: string; asset: Asset }) => <Row label="Available">{balance === undefined ? NONE : `${fmtAmount(Number(balance))} ${asset.code}`}</Row>;

function MarketForm({ asset, side }: { asset: Asset; side: Side }) {
  const [amount, setAmount] = useState("");
  const order = useMarketOrder({ asset, side, amount, onDone: () => setAmount("") });
  const { quote, pay, receive, usd } = order;
  return (
    <>
      <Available balance={order.balance} asset={pay} />
      <Field label="Amount" asset={pay} value={amount} onChange={setAmount} invalid={order.issue === "balance"} />
      <Share balance={order.balance} value={amount} onChange={setAmount} />
      <div>
        <Row label="Order value">{usd !== null && usd > 0 ? fmtUsd(usd) : NONE}</Row>
        <Row label="You receive">{quote ? `${fmtAmount(quote.received)} ${receive.code}` : order.loading ? <span className="spinner" /> : NONE}</Row>
      </div>
      <BestPrice order={order} asset={asset} />
      <OrderDetails order={order} asset={asset} side={side} />
      <OrderAction order={order} asset={asset} />
    </>
  );
}

function LimitForm({ asset, side, picked }: { asset: Asset; side: Side; picked: Picked }) {
  const { id: n } = useNetwork();
  const w = useWallet();
  const connect = useConnect();
  const account = useAccount(w.address);
  const book = useBook(asset).data;
  const live = useLivePrice(asset);
  const [price, setPrice] = useState(picked?.price ?? "");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (picked) setPrice(picked.price);
  }, [picked]);

  const buy = side === "buy";
  const pay = buy ? USDC[n] : asset;
  const receive = buy ? asset : USDC[n];
  const p = toUnits(price) ?? 0n;
  const s = limitSize(side, toUnits(amount) ?? 0n, p);
  const total = (p * s) / SCALE;
  const market = book?.mid ?? live;
  const check = limitCheck({ side, price: Number(price), best: (buy ? book?.asks : book?.bids)?.[0]?.price ?? null, mid: market, totalUsdc: Number(fromUnits(total)), asset });
  const balance = account.data ? (balanceOf(account.data, pay)?.available ?? "0") : undefined;
  // An open order takes one reserve entry, and a first purchase one more for the trustline.
  const issue =
    account.data &&
    walletProblem(
      { exists: account.data.exists, available: Number(balance), spendableXlm: Number(account.data.balances.find((b) => !b.issuer)?.available ?? 0), canReceive: !!balanceOf(account.data, receive) },
      Number(amount || 0),
      balanceOf(account.data, receive) ? 1 : 2,
    );
  const setAway = (pct: number) => market && setPrice(plain(market * (1 + (buy ? -pct : pct) / 100), asset.dp + 1));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await placeLimit(n, asset, side, fromUnits(s), fromUnits(p));
    setBusy(false);
    if (r.ok) setAmount("");
    else setError(r.error);
    for (const k of [`offers:${n}`, `account:${n}`, `book:${n}`, `history:${n}`]) revalidate(k);
  };

  const cta: { label: string; onClick?: () => void; soft?: boolean } = busy
    ? { label: "Waiting for your wallet…" }
    : !ordersEnabled(n)
      ? { label: "Try it on testnet", onClick: () => setNetwork("testnet") }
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
      <Available balance={balance} asset={pay} />
      <Field
        label="Price"
        asset={USDC[n]}
        value={price}
        onChange={setPrice}
        extra={
          <button className="link" disabled={!market} onClick={() => setAway(0)}>
            Market price
          </button>
        }
      />
      <div className="quick" role="group" aria-label="Distance from the market price">
        {[0.5, 1, 2, 5].map((d) => (
          <button key={d} disabled={!market} onClick={() => setAway(d)}>
            {fmtPct(buy ? -d : d, d < 1 ? 1 : 0, true)}
          </button>
        ))}
      </div>
      <Field label="Amount" asset={pay} value={amount} onChange={setAmount} invalid={issue === "balance"} />
      <Share balance={balance} value={amount} onChange={setAmount} />
      <div>
        <Row label="Order value">{total > 0n ? fmtUsd(Number(fromUnits(total))) : NONE}</Row>
        <Row label="You receive">{total > 0n ? `${fmtAmount(Number(fromUnits(buy ? s : total)))} ${receive.code}` : NONE}</Row>
        <Row label="Platform fee">None</Row>
      </div>
      {check && <Note tone={check.level === "block" ? "bad" : "warn"}>{check.text}</Note>}
      {issue === "no-xlm" && <Note tone="warn">Stellar locks 0.5 XLM for each open order and each new asset. You get it back when the order closes.</Note>}
      <button className={`btn cta ${cta.soft ? "soft" : "accent"}`} disabled={!cta.onClick} aria-busy={busy} onClick={cta.onClick}>
        {busy && <span className="spinner" />}
        {cta.label}
      </button>
      {error && <Note tone="bad">{error}</Note>}
      <AccountSetup compact />
    </>
  );
}

export function SpotTicket({ asset, startLimit, picked }: { asset: Asset; startLimit: boolean; picked: Picked }) {
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<"market" | "limit">(startLimit ? "limit" : "market");
  const limits = asset.route === "stellar";

  useEffect(() => {
    if (picked && limits) setType("limit");
  }, [picked, limits]);

  return (
    <section className="card ticket" aria-label="Order">
      <div className="seg side" role="group" aria-label="Side">
        {(["buy", "sell"] as const).map((s) => (
          <button key={s} data-side={s} aria-pressed={side === s} onClick={() => setSide(s)}>
            {s === "buy" ? "Buy" : "Sell"}
          </button>
        ))}
      </div>
      {limits && (
        <div className="tabs pills small" role="group" aria-label="Order type">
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
