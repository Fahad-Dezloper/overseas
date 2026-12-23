const nf = new Map<string, Intl.NumberFormat>();
function fmt(min: number, max: number) {
  const k = `${min}-${max}`;
  let f = nf.get(k);
  if (!f) nf.set(k, (f = new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f;
}

/** Shown when a number is not known. */
export const NONE = "-";

export const fmtNum = (n: number, dp = 2): string => (Number.isFinite(n) ? fmt(dp, dp).format(n) : NONE);

/** Token amounts: more decimals for smaller numbers, no trailing zeros. */
export function fmtAmount(n: number): string {
  if (!Number.isFinite(n)) return NONE;
  const a = Math.abs(n);
  if (a > 0 && a < 0.0000001) return "<0.0000001";
  return fmt(0, a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.001 ? 6 : 7).format(n);
}

export function fmtUsd(n: number, dp = 2): string {
  if (!Number.isFinite(n)) return NONE;
  if (dp === 2 && n > 0 && n < 0.01) return "<$0.01";
  return `${n < 0 ? "-" : ""}$${fmt(dp, dp).format(Math.abs(n))}`;
}

export function fmtUsdCompact(n: number): string {
  if (!Number.isFinite(n)) return NONE;
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}$${fmt(2, 2).format(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}$${fmt(2, 2).format(a / 1e6)}M`;
  if (a >= 1e4) return `${sign}$${fmt(1, 1).format(a / 1e3)}K`;
  return `${sign}$${fmt(2, 2).format(a)}`;
}

/** A percentage already in percent units: 1.5 is "1.50%". */
export function fmtPct(pct: number, dp = 2, signed = false): string {
  if (!Number.isFinite(pct)) return NONE;
  const s = fmt(dp, dp).format(Math.abs(pct));
  const zero = Number(s) === 0;
  return `${zero ? "" : pct < 0 ? "-" : signed ? "+" : ""}${s}%`;
}

export const shortAddr = (a: string, n = 4): string => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);

export const fmtTime = (unix: number): string => (unix ? new Date(unix * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : NONE);

export function fmtAgo(unix: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.floor(now - unix));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const fmtEta = (seconds: number): string => (seconds < 90 ? `about ${Math.round(seconds)} sec` : `about ${Math.round(seconds / 60)} min`);
