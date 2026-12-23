import { Candles, Swap, WalletIcon } from "../ui/icons";

export const NAV = [
  { href: "/swap", label: "Swap", icon: Swap, group: "Trade" },
  { href: "/spot", label: "Spot", icon: Candles, group: "Trade" },
  { href: "/portfolio", label: "Portfolio", icon: WalletIcon, group: "Account" },
] as const;
