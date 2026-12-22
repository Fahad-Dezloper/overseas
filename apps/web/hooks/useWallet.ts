"use client";
import { useSyncExternalStore } from "react";
import { loadAccountInfo, readConfig, readPendingWithdrawals, readShares, type AccountInfo } from "@/lib/chain/tx";
import { wallet, type WalletState } from "@/lib/chain/wallet";
import { useQuery } from "./useQuery";

const IDLE: WalletState = { status: "idle" };

export function useWallet(): WalletState {
  return useSyncExternalStore(wallet.subscribe, wallet.get, () => IDLE);
}

export function useAccount(address?: string) {
  return useQuery<AccountInfo>(address ? `account:${address}` : null, () => loadAccountInfo(address!), { refreshMs: 15_000 });
}

/** Exchange parameters (exec fee, order expiry, withdrawal cooldown) read from the contract. */
export function useExchangeConfig() {
  return useQuery("chain:config", () => readConfig(), { refreshMs: 300_000 });
}

export function useShares(address?: string) {
  return useQuery<bigint>(address ? `chain:shares:${address}` : null, () => readShares(address!), { refreshMs: 20_000 });
}

export function usePendingWithdrawals(address?: string) {
  return useQuery(address ? `chain:pending:${address}` : null, () => readPendingWithdrawals(address!), { refreshMs: 20_000 });
}
