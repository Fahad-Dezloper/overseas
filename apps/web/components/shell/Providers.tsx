"use client";
import { useEffect } from "react";
import { restoreWallet } from "@/lib/chain/wallet";
import { venue } from "@/lib/venue";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    venue.startFeed?.();
    void restoreWallet();
  }, []);
  return <>{children}</>;
}
