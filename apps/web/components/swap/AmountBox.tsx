"use client";
import { useState } from "react";
import { isAmountInput, normaliseAmount, portion } from "@/lib/amount";
import type { Asset } from "@/lib/assets";
import { fmtAmount, fmtUsd } from "@/lib/format";
import { Skeleton } from "../ui/Feedback";
import { ChevronDown, FlipIcon, WalletIcon } from "../ui/icons";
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

/** The pay and receive boxes with the switch between them. */
export function AmountPair({ onFlip, children }: { onFlip: () => void; children: React.ReactNode }) {
  const [turns, setTurns] = useState(0);
  return (
    <div className="amounts">
      <div className="amounts-pair" key={turns} data-flipped={turns > 0}>
        {children}
      </div>
      <button className="flip" aria-label="Switch what you pay and receive" onClick={() => (setTurns((t) => t + 1), onFlip())}>
        <FlipIcon size={15} style={{ transform: `rotate(${turns * 180}deg)` }} />
      </button>
    </div>
  );
}

/** One half of the swap card: label, large amount, and the asset button. */
export function AmountBox({ label, asset, onOpen, usd, balance, onChange, value, loading, invalid }: Props) {
  // Long numbers shrink to the width they have instead of being cut off. A digit is about 0.64 of the font size.
  const fontSize = `clamp(13px, ${(100 / (Math.max(value.length, 1) * 0.64)).toFixed(2)}cqw, 32px)`;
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
        <div className="amount-number">
          {onChange ? (
            <input
              className="amount-input num"
              style={{ fontSize }}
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
            <output className={`amount-input num${value ? "" : " blank"}`} style={{ fontSize }} aria-label={`${label} amount in ${asset.code}`}>
              {loading && !value ? <Skeleton width={150} height={28} /> : <span className={loading ? "refreshing" : "settle"}>{value || "0.0"}</span>}
            </output>
          )}
        </div>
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
