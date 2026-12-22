"use client";
import { useState } from "react";
import { revalidate } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { addUsdcTrustline, fundWithFriendbot, getTestUsdc } from "@/lib/chain/tx";
import { fmtNum } from "@/lib/format";
import { Check } from "../ui/icons";

/** Three testnet steps a new wallet needs before it can trade: XLM for fees, a USDC trustline, test USDC. */
export function AccountSetup({ compact }: { compact?: boolean }) {
  const w = useWallet();
  const acc = useAccount(w.address);
  const [busy, setBusy] = useState<string | null>(null);
  if (!w.address) return null;
  const a = acc.data;
  const refresh = () => revalidate(`account:${w.address}`);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
      refresh();
      setTimeout(refresh, 3000);
    }
  };

  const steps = [
    { key: "fund", label: "Fund with test XLM", done: !!a?.exists, detail: a?.exists ? `${fmtNum(a.xlm, 0)} XLM` : "Friendbot, for network fees", action: () => fundWithFriendbot(w.address!) },
    { key: "trust", label: "Add test-USDC trustline", done: !!a?.hasUsdcTrust, detail: a?.hasUsdcTrust ? "Ready" : "One signature", action: () => addUsdcTrustline() },
    { key: "usdc", label: "Get test USDC", done: (a?.usdc ?? 0) >= 10, detail: a?.hasUsdcTrust ? `${fmtNum(a?.usdc ?? 0)} USDC` : "Margin for trading", action: () => getTestUsdc(w.address!) },
  ];
  if (compact && steps.every((s) => s.done)) return null;
  const firstOpen = steps.findIndex((s) => !s.done);

  return (
    <div className="col" style={{ gap: 6 }}>
      {!compact && <div className="note">Testnet setup. Nothing here uses real money.</div>}
      {steps.map((s, i) => (
        <div key={s.key} className="row" style={{ justifyContent: "space-between", minHeight: 30 }}>
          <div className="row" style={{ gap: 8 }}>
            <span className={`glyph`} style={{ width: 18, height: 18, fontSize: 10, color: s.done ? "var(--up)" : undefined }}>
              {s.done ? <Check size={11} /> : i + 1}
            </span>
            <div className="col">
              <span style={{ fontSize: 12, fontWeight: 550 }}>{s.label}</span>
              <span className="faint" style={{ fontSize: 11 }}>
                {acc.loading ? "Checking…" : s.detail}
              </span>
            </div>
          </div>
          {(!s.done || s.key === "usdc") && (
            <button className={`btn sm${i === firstOpen ? " primary" : ""}`} disabled={!!busy || (firstOpen !== -1 && i > firstOpen) || acc.loading} onClick={() => run(s.key, s.action)}>
              {busy === s.key ? <span className="spinner" /> : s.done ? "More" : "Go"}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
