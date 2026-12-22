"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DATA_SOURCE } from "@/lib/config";
import { feedStatus } from "@/lib/live";
import { Logo, Moon, Sun } from "../ui/icons";
import { WalletButton } from "../wallet/WalletButton";
import { NAV } from "./SideNav";

function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as "dark" | "light") ?? "dark");
  }, []);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      className="icon-btn"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        localStorage.setItem("orbitfx-theme", next);
        window.dispatchEvent(new Event("orbitfx-theme"));
        setTheme(next);
      }}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </button>
  );
}

function FeedPill() {
  const status = useSyncExternalStore(feedStatus.subscribe, feedStatus.get, () => (DATA_SOURCE === "mock" ? "mock" : "connecting"));
  if (status === "mock")
    return (
      <span className="pill warn" title="NEXT_PUBLIC_DATA_SOURCE=mock: generated data, no backend">
        <span className="dot" /> Demo data
      </span>
    );
  const cls = status === "open" ? "ok" : status === "closed" ? "bad" : "";
  const label = status === "open" ? "Live" : status === "closed" ? "Offline" : "Connecting";
  return (
    <span className={`pill ${cls}`} title="Oracle-round and fills feed from the OrbitFX API">
      <span className={`dot${status === "open" ? " pulse" : ""}`} /> {label}
    </span>
  );
}

export function TopBar() {
  const path = usePathname();
  const pro = path.startsWith("/pro"); // mainnet prices, with its own feed status
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="OrbitFX home">
        <Logo />
        <span className="brand-name">OrbitFX</span>
      </Link>
      <nav className="nav" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path.startsWith(n.match) ? "page" : undefined}>
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="topbar-right">
        <span className="hide-sm">
          {!pro && <FeedPill />}
        </span>
        <span className="pill hide-sm" title={pro ? "Real market prices. Orders are switched off." : "Every transaction runs on Stellar testnet. Swap prices are live mainnet quotes."}>
          {pro ? "Prices only" : "Testnet"}
        </span>
        <ThemeToggle />
        <WalletButton />
      </div>
    </header>
  );
}
