"use client";
import { useEffect } from "react";
import { restoreWallet } from "@/lib/chain/wallet";
import { restoreNetwork } from "@/lib/network";
import { restoreSettings } from "@/lib/settings";

/** Restores what was saved in this browser. Runs after hydration so server and client markup match. */
export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    restoreNetwork();
    restoreSettings();
    void restoreWallet();
  }, []);
  return <>{children}</>;
}
