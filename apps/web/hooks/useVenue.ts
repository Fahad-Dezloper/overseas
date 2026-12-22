"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { prices, setTick, type Tick } from "@/lib/live";
import { venue, type Candle, type PricePoint, type VenueAccount, type VenueFill, type VenueMarket } from "@/lib/venue";
import { useQuery } from "./useQuery";

export function useMarkets() {
  const q = useQuery<VenueMarket[]>("markets", () => venue.markets(), { refreshMs: 15_000 });
  useEffect(() => {
    q.data?.forEach((m) => {
      if (m.price && m.priceTs) setTick(m.id, { ts: m.priceTs, price: m.price });
    });
  }, [q.data]);
  return q;
}

export function useMarket(id: string): VenueMarket | undefined {
  const { data } = useMarkets();
  return useMemo(() => data?.find((m) => m.id === id), [data, id]);
}

export function useTick(market: string): Tick | undefined {
  return useSyncExternalStore(
    prices.subscribe,
    () => prices.get()[market],
    () => undefined,
  );
}

export function useCandles(market: string, tf: string, limit: number) {
  return useQuery<Candle[]>(`candles:${market}:${tf}:${limit}`, () => venue.candles(market, tf, limit), { refreshMs: 60_000 });
}

/** 24h of hourly candles, for the 24h change and sparklines. */
export function useDayCandles(market: string) {
  return useCandles(market, "1h", 25);
}

export function useRounds(market: string) {
  return useQuery<PricePoint[]>(venue.rounds ? `rounds:${market}` : null, () => venue.rounds!(market, 40), { refreshMs: 60_000 });
}

export function useFills(market?: string) {
  return useQuery<VenueFill[]>(`fills:${market ?? "all"}`, () => venue.fills(market, 40), { refreshMs: 20_000 });
}

export function useVenueAccount(address?: string) {
  return useQuery<VenueAccount>(address ? `positions:${address}` : null, () => venue.account(address!), { refreshMs: 5_000 });
}
