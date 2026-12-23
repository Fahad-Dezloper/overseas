"use client";
/** Shown only when USDC is left in the Base account, which normally never happens. */
import { useState } from "react";
import { revalidate } from "@/hooks/useQuery";
import { friendlyError } from "@/lib/chain/errors";
import { assertSame } from "@/lib/chain/tx";
import { signTx } from "@/lib/chain/wallet";
import { useNetwork } from "@/lib/network";
import { remote } from "@/lib/remote";
import { toast, updateToast } from "@/lib/toast";

export function BringBack({ address }: { address: string }) {
  const { id: n } = useNetwork();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const id = toast({ kind: "pending", title: "Bring USDC back", body: "Confirm in your wallet…" });
    try {
      const { xdr } = await remote.buildReturn(n, address);
      const signed = await signTx(n, xdr, address);
      assertSame(n, xdr, signed);
      updateToast(id, { body: "Sending…" });
      await remote.submitReturn(n, signed);
      updateToast(id, { kind: "success", body: "Your USDC is on its way to your Stellar wallet. It takes about a minute." });
      for (const s of [30_000, 60_000, 90_000]) setTimeout(() => (revalidate("remote:"), revalidate("account:")), s);
    } catch (e) {
      updateToast(id, { kind: "error", body: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="setup">
      <div className="setup-step">
        <div className="grow">
          <div className="setup-title">USDC is waiting in your Base account</div>
          <div className="help">Move it to your Stellar wallet with one signature. A small network fee is taken from it.</div>
        </div>
        <button className="btn sm accent" disabled={busy} onClick={run}>
          {busy ? <span className="spinner" aria-label="Working" /> : "Bring it back"}
        </button>
      </div>
    </div>
  );
}
