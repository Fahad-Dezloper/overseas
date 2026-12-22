"use client";
import { useSyncExternalStore } from "react";
import { createStore } from "@/lib/store";

/** One shared 1 Hz clock (unix seconds) for every countdown on the page. */
const clock = createStore(0);
let timer: ReturnType<typeof setInterval> | undefined;
let users = 0;

function subscribe(fn: () => void) {
  const unsub = clock.subscribe(fn);
  if (users++ === 0) {
    clock.set(Math.floor(Date.now() / 1000));
    timer = setInterval(() => clock.set(Math.floor(Date.now() / 1000)), 1000);
  }
  return () => {
    unsub();
    if (--users === 0 && timer) clearInterval(timer);
  };
}

export function useNow(): number {
  return useSyncExternalStore(subscribe, clock.get, () => 0);
}
