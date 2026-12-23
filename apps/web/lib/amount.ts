/** Exact amount arithmetic. Stellar amounts have 7 decimals and are handled as integers, always rounded down. */
export const SCALE = 10_000_000n;

/** Text the amount field may hold while typing: up to 12 digits and 7 decimals. */
export const isAmountInput = (s: string) => /^\d{0,12}(\.\d{0,7})?$/.test(s);

/** Clean pasted or typed text: drops spaces and thousands separators, and accepts a decimal comma. */
export function normaliseAmount(s: string): string {
  const t = s.trim().replace(/\s/g, "");
  if (/^\d+,\d+$/.test(t) && !/^\d{1,3},\d{3}$/.test(t)) return t.replace(",", ".");
  return t.replace(/,/g, "");
}

/** "12.5" to 125000000n. Null when the text is not a plain positive number. */
export function toUnits(s: string): bigint | null {
  const m = /^(\d{0,15})(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  return BigInt(m[1] || "0") * SCALE + BigInt((m[2] ?? "").slice(0, 7).padEnd(7, "0") || "0");
}

/** 125000000n to "12.5". */
export function fromUnits(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const frac = (a % SCALE).toString().padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${a / SCALE}${frac ? `.${frac}` : ""}`;
}

/** A share of a balance, rounded down so it can never exceed it. */
export function portion(balance: string, percent: number): string {
  const v = toUnits(balance);
  return v === null ? "0" : fromUnits((v * BigInt(percent)) / 100n);
}

/** Smallest amount accepted after `bps` of slippage, rounded down. */
export const afterSlippage = (v: bigint, bps: number): bigint => (v * BigInt(10_000 - bps)) / 10_000n;
