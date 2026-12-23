"use client";
import { useSyncExternalStore } from "react";
import { wallet, type WalletState } from "@/lib/chain/wallet";
import { fetchAccount, type Account } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { useQuery } from "./useQuery";

const IDLE: WalletState = { status: "idle" };

export function useWallet(): WalletState {
  return useSyncExternalStore(wallet.subscribe, wallet.get, () => IDLE);
}

/** Balances of an address on the network chosen in the app. */
export function useAccount(address?: string) {
  const { id } = useNetwork();
  return useQuery<Account>(address ? `account:${id}:${address}` : null, () => fetchAccount(id, address!), { refreshMs: 15_000 });
}
