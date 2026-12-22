/** JSON-safe copy: bigint → decimal string (i128 amounts and prices exceed Number precision). */
export function toJson(v: unknown): unknown {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}
