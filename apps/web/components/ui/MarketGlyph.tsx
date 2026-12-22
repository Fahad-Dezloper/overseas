import { metaOf } from "@/lib/markets";

export function MarketGlyph({ market, large }: { market: string; large?: boolean }) {
  const m = metaOf(market);
  return (
    <span className={`glyph${large ? " lg" : ""}`} aria-hidden>
      {m.glyph}
    </span>
  );
}
