"use client";
import { useEffect, useRef, useState } from "react";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { USDC, XLM } from "@/lib/assets";
import { disconnectWallet, isWrongNetwork } from "@/lib/chain/wallet";
import { explorer } from "@/lib/config";
import { fmtAmount, NONE, shortAddr } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { toast } from "@/lib/toast";
import { ChevronDown, Copy, External } from "../ui/icons";
import { TokenLogo } from "../ui/TokenLogo";
import { AccountSetup } from "./AccountSetup";
import { useConnect } from "./useConnect";

export function WalletButton() {
  const net = useNetwork();
  const w = useWallet();
  const acc = useAccount(w.address);
  const connect = useConnect();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (w.status !== "connected" || !w.address) {
    return (
      <button className="btn accent pill" onClick={connect} disabled={w.status === "connecting"}>
        {w.status === "connecting" && <span className="spinner" />}
        <span>
          Connect<span className="show-sm"> wallet</span>
        </span>
      </button>
    );
  }

  const address = w.address;
  const wrong = isWrongNetwork(w, net.id);
  return (
    <div ref={ref} className="wallet">
      <button ref={trigger} className="btn pill" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog">
        <span className={`dot ${wrong ? "down" : "up"}`} aria-hidden />
        {shortAddr(address)}
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Wallet">
          <div className="row between">
            <div>
              <div className="strong">{shortAddr(address, 6)}</div>
              <div className="help">{wrong ? <span className="down">On another network</span> : `Connected on ${net.label}`}</div>
            </div>
            <div className="row tight">
              <button
                className="icon-btn"
                aria-label="Copy address"
                onClick={() =>
                  navigator.clipboard.writeText(address).then(
                    () => toast({ kind: "info", title: "Address copied", ttl: 2_000 }),
                    () => toast({ kind: "error", title: "The address could not be copied" }),
                  )
                }
              >
                <Copy size={16} />
              </button>
              <a className="icon-btn" aria-label="View account in the explorer" href={explorer.account(net.id, address)} target="_blank" rel="noreferrer">
                <External size={16} />
              </a>
            </div>
          </div>
          <div className="stack">
            {[USDC[net.id], XLM].map((a) => (
              <div key={a.id} className="row between">
                <span className="row">
                  <TokenLogo asset={a} size={22} badge={false} /> {a.code}
                </span>
                <span className="num">{acc.data ? fmtAmount(Number(balanceOf(acc.data, a)?.balance ?? 0)) : NONE}</span>
              </div>
            ))}
            {acc.error && !acc.data && <div className="help down">{acc.error.message}</div>}
          </div>
          <AccountSetup />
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
      )}
    </div>
  );
}
