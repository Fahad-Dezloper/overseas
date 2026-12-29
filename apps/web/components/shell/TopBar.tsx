"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { assetsOf } from "@/lib/assets";
import { NETWORK_SWITCH, NETWORKS, type NetworkId } from "@/lib/config";
import { setNetwork, useNetwork } from "@/lib/network";
import { TokenSelector } from "../swap/TokenSelector";
import { Search } from "../ui/icons";
import { WalletButton } from "../wallet/WalletButton";

export function NetworkSwitch({ block }: { block?: boolean }) {
  const net = useNetwork();
  return (
    <div className={`seg network-switch${block ? " block" : ""}`} role="group" aria-label="Network">
      {(["mainnet", "testnet"] as NetworkId[]).map((n) => (
        <button key={n} aria-pressed={net.id === n} data-net={n} onClick={() => setNetwork(n)} title={n === "mainnet" ? "Real prices and real balances" : "Free money without value"}>
          <span className="dot" aria-hidden /> {NETWORKS[n].label}
        </button>
      ))}
    </div>
  );
}

/** Opens the asset picker from anywhere, also with the "/" key. */
function SearchAssets() {
  const net = useNetwork();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (e.key !== "/" || typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button className="search-pill" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="Search assets">
        <Search size={16} />
        <span>Search gold, euro, treasuries</span>
        <kbd>/</kbd>
      </button>
      <TokenSelector open={open} onClose={() => setOpen(false)} assets={assetsOf(net.id)} onPick={(a) => router.push(`/spot/${a.id}`)} />
    </>
  );
}

export function TopBar() {
  const net = useNetwork();
  return (
    <header className="topbar">
      <Link href="/swap" className="brand" aria-label="Overseas Exchange home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="show-md" src="/brand/name-light.svg" alt="" width={213} height={12} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hide-md" src="/brand/icon.svg" alt="" width={32} height={32} />
      </Link>
      <SearchAssets />
      <div className="topbar-right">
        {NETWORK_SWITCH && (
          <>
            <div className="show-md">
              <NetworkSwitch />
            </div>
            <button className="net-pill hide-md" data-net={net.id} onClick={() => setNetwork(net.id === "mainnet" ? "testnet" : "mainnet")} aria-label={`Network: ${net.label}. Switch`}>
              <span className="dot" aria-hidden /> {net.label}
            </button>
          </>
        )}
        <WalletButton />
      </div>
    </header>
  );
}
