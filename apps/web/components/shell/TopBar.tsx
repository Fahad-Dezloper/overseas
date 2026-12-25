"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { assetsOf } from "@/lib/assets";
import { NETWORKS, type NetworkId } from "@/lib/config";
import { setNetwork, useNetwork } from "@/lib/network";
import { TokenSelector } from "../swap/TokenSelector";
import { Search, Sliders } from "../ui/icons";
import { WalletButton } from "../wallet/WalletButton";
import { NAV } from "./nav";
import { SettingsModal } from "./SettingsModal";

export function NetworkSwitch({ block }: { block?: boolean }) {
  const net = useNetwork();
  return (
    <div className={`seg network-switch${block ? " block" : ""}`} role="group" aria-label="Network">
      {(["mainnet", "testnet"] as NetworkId[]).map((n) => (
        <button key={n} aria-pressed={net.id === n} data-net={n} onClick={() => setNetwork(n)} title={n === "mainnet" ? "Real prices and real balances" : "Free test money without value"}>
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
  const [settings, setSettings] = useState(false);
  return (
    <header className="topbar">
      <Link href="/swap" className="brand" aria-label="Overseas Exchange home">
        Overseas<span className="show-md"> Exchange</span>
      </Link>
      <SearchAssets />
      <div className="topbar-right">
        <div className="show-md">
          <NetworkSwitch />
        </div>
        <button className="net-pill hide-md" data-net={net.id} onClick={() => setSettings(true)} aria-label={`Network: ${net.label}. Change`}>
          <span className="dot" aria-hidden /> {net.label}
        </button>
        <button className="icon-btn round show-md" aria-label="Settings" onClick={() => setSettings(true)}>
          <Sliders size={17} />
        </button>
        <WalletButton />
      </div>
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </header>
  );
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="bottomnav" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
          <Icon size={20} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
