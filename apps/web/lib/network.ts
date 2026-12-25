"use client";
/** Which Stellar network the app reads and trades on. Remembered between visits. */
import { useSyncExternalStore } from "react";
import { NETWORK_SWITCH, NETWORKS, type NetworkConfig, type NetworkId } from "./config";
import { createStore } from "./store";

const KEY = "overseas-network";
export const DEFAULT_NETWORK: NetworkId = NETWORK_SWITCH ? "mainnet" : "testnet";

export const network = createStore<NetworkId>(DEFAULT_NETWORK);

export function restoreNetwork(): void {
  if (!NETWORK_SWITCH) return;
  try {
    const v = localStorage.getItem(KEY);
    if (v === "testnet" || v === "mainnet") network.set(v);
  } catch {
    // storage is blocked: keep the default
  }
}

export function setNetwork(n: NetworkId): void {
  network.set(n);
  try {
    localStorage.setItem(KEY, n);
  } catch {
    // storage is blocked: the choice lasts until the page is closed
  }
}

export function useNetwork(): NetworkConfig {
  return NETWORKS[useSyncExternalStore(network.subscribe, network.get, () => DEFAULT_NETWORK)];
}
