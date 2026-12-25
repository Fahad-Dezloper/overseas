"use client";
/** Main menu on larger screens: pages first, then every asset with its move today. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useMarkets } from "@/hooks/useMarkets";
import { assetsOf } from "@/lib/assets";
import { useNetwork } from "@/lib/network";
import { Logo, PanelIcon, Sliders } from "../ui/icons";
import { Change } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { NAV } from "./nav";
import { SettingsModal } from "./SettingsModal";

const KEY = "overseas.sidebar";

export function Sidebar() {
  const path = usePathname();
  const net = useNetwork();
  const { stats } = useMarkets();
  const [small, setSmall] = useState(false);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    try {
      setSmall(localStorage.getItem(KEY) === "small");
    } catch {
      // Storage can be blocked. The menu then opens at full width.
    }
  }, []);
  const toggle = () => {
    setSmall(!small);
    try {
      localStorage.setItem(KEY, small ? "full" : "small");
    } catch {
      // Only the preference is lost.
    }
  };
  const here = (href: string) => (path.toLowerCase() === href.toLowerCase() ? "page" : undefined);
  const page = (href: string) => (path.startsWith(href) ? "page" : undefined);
  return (
    <aside className="sidebar" data-small={small}>
      <div className="side-head">
        <Link href="/swap" className="brand" aria-label="Overseas home">
          <Logo size={26} />
          <span className="side-text">Overseas</span>
        </Link>
        <button className="side-toggle" onClick={toggle} aria-label={small ? "Widen the menu" : "Narrow the menu"} aria-expanded={!small}>
          <PanelIcon size={18} />
        </button>
      </div>
      <nav className="side-scroll" aria-label="Main">
        {(["Trade", "Account"] as const).map((group) => (
          <div key={group} className="side-group">
            <span className="side-label">{group}</span>
            {NAV.filter((i) => i.group === group).map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="side-item" aria-current={page(href)} title={label}>
                <Icon size={20} />
                <span className="side-text">{label}</span>
              </Link>
            ))}
          </div>
        ))}
        <div className="side-group">
          <span className="side-label">Markets</span>
          {assetsOf(net.id).map((a) => (
            <Link key={a.id} href={`/spot/${a.id}`} className="side-item side-asset" aria-current={here(`/spot/${a.id}`)} title={a.name}>
              <TokenLogo asset={a} size={20} badge={false} />
              <span className="side-text">{a.code}</span>
              <Change pct={stats[a.id]?.changePct} className="side-text side-change" />
            </Link>
          ))}
        </div>
      </nav>
      <button className="side-item side-foot" onClick={() => setSettings(true)} title="Settings">
        <Sliders size={20} />
        <span className="side-text">Settings</span>
      </button>
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </aside>
  );
}
