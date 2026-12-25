import { Candles, Swap, WalletIcon } from "../ui/icons";

export const NAV = [
  { href: "/swap", label: "Swap", icon: Swap },
  { href: "/spot", label: "Spot", icon: Candles },
  { href: "/portfolio", label: "Portfolio", icon: WalletIcon },
] as const;
