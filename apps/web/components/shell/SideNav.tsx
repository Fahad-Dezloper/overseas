"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DEFAULT_MARKET } from "@/lib/markets";
import { Candles, Chart, Loop, Swap, Vault } from "../ui/icons";

export const NAV = [
  { href: "/swap", match: "/swap", label: "Swap", group: "Live prices", icon: Swap },
  { href: "/pro/GOLD", match: "/pro", label: "Pro", group: "Live prices", icon: Chart },
  { href: "/arb", match: "/arb", label: "Arbitrage", group: "Live prices", icon: Loop },
  { href: `/trade/${DEFAULT_MARKET}`, match: "/trade", label: "Practice", group: "Testnet", icon: Candles },
  { href: "/vault", match: "/vault", label: "Practice vault", group: "Testnet", icon: Vault },
];

export function SideNav() {
  const path = usePathname();
  return (
    <nav className="sidenav" aria-label="Main">
      {[...new Set(NAV.map((n) => n.group))].map((group) => (
        <div key={group} className="col" style={{ gap: 2 }}>
          <div className="sidenav-group">{group}</div>
          {NAV.filter((n) => n.group === group).map(({ href, match, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path.startsWith(match) ? "page" : undefined}>
              <Icon size={16} /> {label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
