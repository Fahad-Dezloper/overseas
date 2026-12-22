import { createStore } from "./store";

export type ToastKind = "info" | "pending" | "success" | "error";

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  body?: string;
  href?: string;
  hrefLabel?: string;
  /** ms; 0 keeps it until dismissed or updated. */
  ttl: number;
}

export const toasts = createStore<Toast[]>([]);
let seq = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function schedule(t: Toast) {
  const old = timers.get(t.id);
  if (old) clearTimeout(old);
  if (t.ttl > 0) timers.set(t.id, setTimeout(() => dismiss(t.id), t.ttl));
}

const DEFAULT_TTL: Record<ToastKind, number> = { info: 5000, pending: 0, success: 7000, error: 10000 };

export function toast(t: Omit<Toast, "id" | "ttl"> & { ttl?: number }): number {
  const full: Toast = { ...t, id: seq++, ttl: t.ttl ?? DEFAULT_TTL[t.kind] };
  toasts.set((list) => [...list.slice(-4), full]);
  schedule(full);
  return full.id;
}

export function updateToast(id: number, patch: Partial<Omit<Toast, "id">>): void {
  let updated: Toast | undefined;
  toasts.set((list) =>
    list.map((t) => {
      if (t.id !== id) return t;
      updated = { ...t, ...patch, ttl: patch.ttl ?? (patch.kind ? DEFAULT_TTL[patch.kind] : t.ttl) };
      return updated;
    }),
  );
  if (updated) schedule(updated);
}

export function dismiss(id: number): void {
  toasts.set((list) => list.filter((t) => t.id !== id));
}
