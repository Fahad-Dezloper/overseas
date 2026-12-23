"use client";
import { useRef } from "react";
import { fmtPct, fmtUsd, NONE } from "@/lib/format";

/** A live price that blinks green or red for a moment when it changes. */
export function Price({ value, dp, className = "" }: { value: number | null | undefined; dp: number; className?: string }) {
  const seen = useRef<{ value: number | null; dir: string; n: number }>({ value: null, dir: "", n: 0 });
  const s = seen.current;
  if (typeof value === "number" && value !== s.value) seen.current = { value, dir: s.value === null ? "" : value > s.value ? "flash-up" : "flash-down", n: s.n + 1 };
  return (
    <span key={seen.current.n} className={`num ${seen.current.dir} ${className}`}>
      {typeof value === "number" ? fmtUsd(value, dp) : NONE}
    </span>
  );
}

/** 24 h change with a sign, a colour and an arrow, so it does not rely on colour alone. */
export function Change({ pct, className = "" }: { pct: number | null | undefined; className?: string }) {
  if (typeof pct !== "number") return <span className={`num faint ${className}`}>{NONE}</span>;
  const flat = Math.abs(pct) < 0.005;
  return (
    <span className={`num change ${flat ? "muted" : pct > 0 ? "up" : "down"} ${className}`}>
      {!flat && <span aria-hidden>{pct > 0 ? "▲" : "▼"}</span>}
      {fmtPct(pct, 2, true)}
    </span>
  );
}
