import { API_URL } from "../config";
import type { Api } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ApiError(`API unreachable at ${API_URL}`);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(body?.error ?? `API ${res.status} on ${path}`, res.status);
  }
  return (await res.json()) as T;
}

const q = (params: Record<string, string | number | undefined>) => {
  const s = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
  return s ? `?${s}` : "";
};

export const liveApi: Api = {
  kind: "live",
  health: () => get("/health"),
  markets: () => get("/markets"),
  prices: (market, limit) => get(`/prices/${market}${q({ limit })}`),
  candles: (market, tf, limit) => get(`/candles/${market}${q({ tf, limit })}`),
  positions: (address) => get(`/positions/${address}`),
  orders: (address) => get(`/orders/${address}`),
  trades: (market, limit) => get(`/trades${q({ market, limit })}`),
  vault: () => get("/vault"),
  arb: () => get("/arb"),
  swapQuote: (instrument, side, amount) => get(`/swap/quote${q({ instrument, side, amount })}`),
};
