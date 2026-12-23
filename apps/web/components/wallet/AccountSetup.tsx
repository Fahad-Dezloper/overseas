"use client";
import { useState } from "react";
import { revalidate } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { USDC } from "@/lib/assets";
import { getTestMoney, TEST_USDC } from "@/lib/chain/tx";
import { fmtAmount } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";

/** Below this the compact form offers a refill. */
const LOW_USDC = 10;

/** One button that gives a testnet wallet XLM and USDC. Hidden on mainnet, and in compact form once done. */
export function AccountSetup({ compact }: { compact?: boolean }) {
  const net = useNetwork();
  const w = useWallet();
  const acc = useAccount(w.address);
  const [busy, setBusy] = useState(false);
  const a = acc.data;
  if (net.id !== "testnet" || !w.address || !a) return null;
  const address = w.address;
  const usdc = Number(balanceOf(a, USDC.testnet)?.balance ?? 0);
  if (compact && a.exists && usdc >= LOW_USDC) return null;

  const run = async () => {
    setBusy(true);
    try {
      await getTestMoney(address, a.exists);
    } finally {
      setBusy(false);
      revalidate("account:");
      setTimeout(() => revalidate("account:"), 3_000);
    }
  };

  return (
    <div className="setup">
      <div className="setup-step">
        <div className="grow">
          <div className="setup-title">{usdc >= LOW_USDC ? `${fmtAmount(usdc)} test USDC` : "Get test money"}</div>
          <div className="help">{a.exists ? `${TEST_USDC} test USDC, bought with your test XLM. ` : `Free test XLM and ${TEST_USDC} test USDC. `}One signature. It has no real value.</div>
        </div>
        <button className="btn sm accent" disabled={busy} onClick={run}>
          {busy ? <span className="spinner" aria-label="Working" /> : usdc >= LOW_USDC ? "Get more" : "Get it"}
        </button>
      </div>
    </div>
  );
}
