"use client";
/** Main menu on larger screens: a box in the bottom-left corner with the pages and every market. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useMarkets } from "@/hooks/useMarkets";
import { assetsOf } from "@/lib/assets";
import { useNetwork } from "@/lib/network";
import { PanelIcon } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { NAV } from "./nav";

const KEY = "overseas.sidebar";

export function Sidebar() {
  const path = usePathname();
  const net = useNetwork();
  const { stats } = useMarkets();
  const [small, setSmall] = useState(false);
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
    <aside className="dock" data-small={small}>
      <nav className="dock-pages" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={page(href)} title={label}>
            <Icon size={20} />
            <span className="dock-text">{label}</span>
          </Link>
        ))}
      </nav>
      <div className="dock-head">
        <h2 className="dock-text">Markets</h2>
        <button className="icon-btn sm" onClick={toggle} aria-label={small ? "Widen the menu" : "Narrow the menu"} aria-expanded={!small}>
          <PanelIcon size={16} />
        </button>
      </div>
      <nav className="dock-markets" aria-label="Markets">
        {assetsOf(net.id).map((a) => (
          <Link key={a.id} href={`/spot/${a.id}`} aria-current={here(`/spot/${a.id}`)} title={a.name}>
            <TokenLogo asset={a} size={28} badge={false} />
            <span className="dock-text grow">
              <span className="strong block">{a.code}</span>
              <span className="help block ellipsis">{a.name}</span>
            </span>
            <span className="dock-text right">
              <Price value={stats[a.id]?.price} dp={a.dp} className="block" />
              <Change pct={stats[a.id]?.changePct} className="help-size" />
            </span>
          </Link>
        ))}
      </nav>
    </aside>
  );
}
