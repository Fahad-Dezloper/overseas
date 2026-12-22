"use client";
import { useEffect, useRef, useState } from "react";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { connectWallet, disconnectWallet, isWrongNetwork } from "@/lib/chain/wallet";
import { explorer } from "@/lib/config";
import { fmtNum, shortAddr } from "@/lib/format";
import { toast } from "@/lib/toast";
import { friendlyError } from "@/lib/chain/errors";
import { ChevronDown, Copy, External } from "../ui/icons";
import { AccountSetup } from "./AccountSetup";

export function useConnect() {
  return async () => {
    try {
      await connectWallet();
    } catch (e) {
      const msg = friendlyError(e);
      if (!/closed|rejected/i.test(msg)) toast({ kind: "error", title: "Wallet not connected", body: msg });
    }
  };
}

export function WalletButton() {
  const w = useWallet();
  const acc = useAccount(w.address);
  const connect = useConnect();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (w.status !== "connected" || !w.address) {
    return (
      <button className="btn primary" onClick={connect} disabled={w.status === "connecting"}>
        {w.status === "connecting" ? <span className="spinner" /> : null}
        Connect wallet
      </button>
    );
  }

  const wrong = isWrongNetwork(w);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {wrong ? <span className="dot down" /> : <span className="dot up" />}
        <span className="mono">{shortAddr(w.address)}</span>
        <span className="hide-sm faint num">{acc.data?.hasUsdcTrust ? `${fmtNum(acc.data.usdc)} USDC` : ""}</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="popover" style={{ right: 0, top: 38, width: 300 }}>
          <div className="panel-body col" style={{ gap: 10 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="mono" style={{ fontSize: 12 }}>
                {shortAddr(w.address, 6)}
              </span>
              <div className="row" style={{ gap: 2 }}>
                <button
                  className="icon-btn"
                  aria-label="Copy address"
                  onClick={() => {
                    void navigator.clipboard.writeText(w.address!);
                    toast({ kind: "info", title: "Address copied", ttl: 2000 });
                  }}
                >
                  <Copy />
                </button>
                <a className="icon-btn" aria-label="View on stellar.expert" href={explorer.account(w.address)} target="_blank" rel="noreferrer">
                  <External />
                </a>
              </div>
            </div>
            <div className="kv">
              <span>Wallet</span>
              <span style={{ textTransform: "capitalize" }}>{w.walletId ?? "—"}</span>
            </div>
            <div className="kv">
              <span>Network</span>
              <span className={wrong ? "down" : ""}>{wrong ? "Wrong network" : "Testnet"}</span>
            </div>
            <div className="kv">
              <span>XLM</span>
              <span>{acc.data ? fmtNum(acc.data.xlm, 2) : "—"}</span>
            </div>
            <div className="kv">
              <span>Test USDC</span>
              <span>{acc.data?.hasUsdcTrust ? fmtNum(acc.data.usdc, 2) : "No trustline"}</span>
            </div>
            <div className="divider" style={{ margin: "2px 0" }} />
            <AccountSetup />
            <div className="divider" style={{ margin: "2px 0" }} />
            <button
              className="btn block"
              onClick={() => {
                setOpen(false);
                void disconnectWallet();
              }}
            >
              Disconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
