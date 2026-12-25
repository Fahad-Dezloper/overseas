"use client";
import { useSyncExternalStore } from "react";
import { createStore } from "./store";

const KEY = "overseas-slippage-bps";
export const DEFAULT_SLIPPAGE_BPS = 50;
export const MAX_SLIPPAGE_BPS = 300;

/** Largest drop between the quote and the fill the user accepts, in basis points. */
export const slippage = createStore<number>(DEFAULT_SLIPPAGE_BPS);

export const validSlippage = (bps: number) => Number.isInteger(bps) && bps >= 1 && bps <= MAX_SLIPPAGE_BPS;

export function restoreSettings(): void {
  try {
    const v = Number(localStorage.getItem(KEY));
    if (validSlippage(v)) slippage.set(v);
  } catch {
    // keep the default
  }
}

export function setSlippage(bps: number): void {
  if (!validSlippage(bps)) return;
  slippage.set(bps);
  try {
    localStorage.setItem(KEY, String(bps));
  } catch {
    // lasts until the page is closed
  }
}

export const useSlippage = () => useSyncExternalStore(slippage.subscribe, slippage.get, () => DEFAULT_SLIPPAGE_BPS);
