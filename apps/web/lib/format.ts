import { PRICE_DECIMALS, USDC_DECIMALS } from "@orbitfx/sdk";
import { metaOf } from "./markets";

export const PRICE_SCALE_N = 10 ** PRICE_DECIMALS;
export const USDC_SCALE_N = 10 ** USDC_DECIMALS;

type Big = string | bigint | number | null | undefined;

const num = (v: Big) => (v === null || v === undefined || v === "" ? NaN : Number(v));

/** Raw 14-decimal contract price → USD per asset. */
export const rawToUsd = (raw: Big) => num(raw) / PRICE_SCALE_N;
/** Raw 7-decimal USDC → number. */
export const usdc = (raw: Big) => num(raw) / USDC_SCALE_N;
export const toUsdcRaw = (n: number) => BigInt(Math.round(n * USDC_SCALE_N));

/** USD per asset → price in the market's conventional quote (USD/MXN is inverted). */
export function toDisplay(market: string, usd: number | null | undefined): number {
  if (usd === null || usd === undefined || !Number.isFinite(usd) || usd <= 0) return NaN;
  return metaOf(market).invert ? 1 / usd : usd;
}

/** Price in the conventional quote → USD per asset. */
export function fromDisplay(market: string, display: number): number {
  if (!Number.isFinite(display) || display <= 0) return NaN;
  return metaOf(market).invert ? 1 / display : display;
}

/** Raw contract price → price in the market's conventional quote. */
export function displayPrice(market: string, raw: Big): number {
  const p = rawToUsd(raw);
  if (!Number.isFinite(p) || p <= 0) return NaN;
  return metaOf(market).invert ? 1 / p : p;
}

/** Price in the conventional quote → raw 14-decimal contract price. */
export function rawFromDisplay(market: string, display: number): bigint {
  if (!Number.isFinite(display) || display <= 0) return 0n;
  const usd = metaOf(market).invert ? 1 / display : display;
  return BigInt(Math.round(usd * PRICE_SCALE_N));
}

const nf = new Map<string, Intl.NumberFormat>();
function fmt(min: number, max: number, extra: Intl.NumberFormatOptions = {}) {
  const k = `${min}-${max}-${JSON.stringify(extra)}`;
  let f = nf.get(k);
  if (!f) nf.set(k, (f = new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max, ...extra })));
  return f;
}

export const DASH = "—";

export function fmtPrice(market: string, display: number): string {
  if (!Number.isFinite(display)) return DASH;
  const dp = metaOf(market).dp;
  return fmt(dp, dp).format(display);
}

export function fmtNum(n: number, dp = 2): string {
  return Number.isFinite(n) ? fmt(dp, dp).format(n) : DASH;
}

export function fmtUsd(n: number, dp = 2): string {
  if (!Number.isFinite(n)) return DASH;
  const s = fmt(dp, dp).format(Math.abs(n));
  return `${n < 0 ? "-" : ""}$${s}`;
}

export function fmtUsdCompact(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}$${fmt(2, 2).format(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}$${fmt(2, 2).format(a / 1e6)}M`;
  if (a >= 1e4) return `${sign}$${fmt(1, 1).format(a / 1e3)}K`;
  return `${sign}$${fmt(2, 2).format(a)}`;
}

export function fmtSigned(n: number, dp = 2, prefix = ""): string {
  if (!Number.isFinite(n)) return DASH;
  const s = fmt(dp, dp).format(Math.abs(n));
  return `${n > 0 ? "+" : n < 0 ? "-" : ""}${prefix}${s}`;
}

export function fmtSignedUsd(n: number, dp = 2): string {
  return fmtSigned(n, dp, "$");
}

export function fmtPct(fraction: number, dp = 2, signed = false): string {
  if (!Number.isFinite(fraction)) return DASH;
  return signed ? `${fmtSigned(fraction * 100, dp)}%` : `${fmt(dp, dp).format(fraction * 100)}%`;
}

export function fmtBpsPct(bps: number, dp = 2, signed = false): string {
  return fmtPct(bps / 10_000, dp, signed);
}

export function shortAddr(a: string, n = 4): string {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a;
}

export function fmtDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return DASH;
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function fmtTime(unix: number): string {
  if (!unix) return DASH;
  return new Date(unix * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function fmtDateTime(unix: number): string {
  if (!unix) return DASH;
  const d = new Date(unix * 1000);
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

export function fmtAgo(unix: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.floor(now - unix));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
