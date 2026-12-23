"use client";
import { isAmountInput, normaliseAmount, portion } from "@/lib/amount";
import type { Asset } from "@/lib/assets";
import { fmtAmount, fmtUsd } from "@/lib/format";
import { Skeleton } from "../ui/Feedback";
import { ChevronDown, WalletIcon } from "../ui/icons";
import { TokenLogo } from "../ui/TokenLogo";

const SHARES = [25, 50, 75, 100];

/** 25%, 50%, 75% and Max of a balance. */
export function QuickAmounts({ balance, onPick }: { balance?: string; onPick: (v: string) => void }) {
  const none = !(Number(balance) > 0);
  return (
    <div className="quick" role="group" aria-label="Part of your balance">
      {SHARES.map((p) => (
        <button key={p} disabled={none} onClick={() => onPick(portion(balance!, p))}>
          {p === 100 ? "Max" : `${p}%`}
        </button>
      ))}
    </div>
  );
}

interface Props {
  label: string;
  asset: Asset;
  onOpen: () => void;
  usd: number | null;
  balance?: string;
  /** Editable when set; otherwise shows `value` as the result. */
  onChange?: (v: string) => void;
  value: string;
  loading?: boolean;
  invalid?: boolean;
}

/** One half of the swap card: label, large amount, and the asset button. */
export function AmountBox({ label, asset, onOpen, usd, balance, onChange, value, loading, invalid }: Props) {
  // Long numbers shrink instead of running under the asset button.
  const size = value.length > 15 ? 20 : value.length > 11 ? 25 : 32;
  return (
    <div className={`amount-box${invalid ? " invalid" : ""}`}>
      <div className="amount-top">
        <span>{label}</span>
        {balance !== undefined && (
          <span className="amount-balance num">
            <WalletIcon size={13} /> {fmtAmount(Number(balance))} {asset.code}
          </span>
        )}
        {onChange && balance !== undefined && <QuickAmounts balance={balance} onPick={onChange} />}
      </div>
      <div className="amount-line">
        {onChange ? (
          <input
            className="amount-input num"
            style={{ fontSize: size }}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.0"
            aria-label={`${label} amount in ${asset.code}`}
            aria-invalid={invalid}
            value={value}
            onChange={(e) => {
              const v = normaliseAmount(e.target.value);
              if (isAmountInput(v)) onChange(v);
            }}
          />
        ) : (
          <output className={`amount-input num${value ? "" : " blank"}`} style={{ fontSize: size }} aria-label={`${label} amount in ${asset.code}`}>
            {loading && !value ? <Skeleton width={150} height={28} /> : <span className={loading ? "refreshing" : "settle"}>{value || "0.0"}</span>}
          </output>
        )}
        <button className="token-btn" onClick={onOpen} aria-label={`${label}: ${asset.name}. Change asset`} aria-haspopup="dialog">
          <TokenLogo asset={asset} size={24} />
          {asset.code}
          <ChevronDown size={14} />
        </button>
      </div>
      <div className="amount-usd num">{usd !== null && usd > 0 ? `≈ ${fmtUsd(usd)}` : "\u00a0"}</div>
    </div>
  );
}
