"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NETWORKS, type NetworkId } from "@/lib/config";
import { setNetwork, useNetwork } from "@/lib/network";
import { Logo, Sliders } from "../ui/icons";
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

export function TopBar() {
  const path = usePathname();
  const net = useNetwork();
  const [settings, setSettings] = useState(false);
  return (
    <header className="topbar">
      <Link href="/swap" className="brand" aria-label="OrbitFX home">
        <Logo size={24} />
        <span className="brand-name">OrbitFX</span>
      </Link>
      <nav className="nav" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path.startsWith(n.href) ? "page" : undefined}>
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="topbar-right">
        <div className="show-md">
          <NetworkSwitch />
        </div>
        <button className="net-pill hide-md" data-net={net.id} onClick={() => setSettings(true)} aria-label={`Network: ${net.label}. Change`}>
          <span className="dot" aria-hidden /> {net.label}
        </button>
        <button className="icon-btn round" aria-label="Settings" onClick={() => setSettings(true)}>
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
