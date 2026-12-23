"use client";
import { friendlyError, REJECTED } from "@/lib/chain/errors";
import { connectWallet } from "@/lib/chain/wallet";
import { toast } from "@/lib/toast";

/** Opens the wallet list. Closing it is not an error. */
export function useConnect() {
  return async () => {
    try {
      await connectWallet();
    } catch (e) {
      const text = friendlyError(e);
      if (text !== REJECTED) toast({ kind: "error", title: "Wallet not connected", body: text });
    }
  };
}
