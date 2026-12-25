/**
 * Daily figures and charts of the tokens on Base. Live prices come straight from the pools instead.
 * GeckoTerminal allows few calls per address, so the server asks once and shares the answer with everyone. Only listed assets can be requested.
 */
import { NextResponse, type NextRequest } from "next/server";
import { assetOf, assetsOf } from "@/lib/assets";
import { TIMEFRAMES } from "@/lib/horizon";
import { baseCandles, basePrices, poolTrades } from "@/lib/server/gecko";

const MESSAGE = "Prices on Base are not available right now. They will return in a minute.";

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const base = assetsOf("mainnet").filter((a) => a.route === "base");
  try {
    if (kind === "prices") return answer(await basePrices(base), 60);
    if (kind === "sparks") {
      // One after another: a burst is what triggers the limit.
      const out: Record<string, number[]> = {};
      for (const a of base) {
        const chart = await baseCandles(a, 3_600).catch(() => null);
        if (chart) out[a.id] = chart.rows.slice(-24).map((c) => c.close);
      }
      if (!Object.keys(out).length) throw new Error("no charts");
      return answer(out, Object.keys(out).length === base.length ? 300 : 20);
    }
    if (kind === "candles") {
      const asset = assetOf("mainnet", req.nextUrl.searchParams.get("asset") ?? "");
      const tf = TIMEFRAMES.find((t) => t.id === req.nextUrl.searchParams.get("tf"));
      if (!asset?.base || !tf) return NextResponse.json({ error: "Unknown asset or timeframe." }, { status: 400 });
      const chart = await baseCandles(asset, tf.sec);
      return chart.source === "binance" ? answer(chart, 5) : answer(chart, 60);
    }
    if (kind === "trades") {
      const asset = assetOf("mainnet", req.nextUrl.searchParams.get("asset") ?? "");
      if (!asset?.base) return NextResponse.json({ error: "Unknown asset." }, { status: 400 });
      return answer(await poolTrades(asset), 10);
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  } catch {
    return NextResponse.json({ error: MESSAGE }, { status: 503 });
  }
}

const answer = (data: unknown, seconds: number) => NextResponse.json(data, { headers: { "cache-control": `public, max-age=${Math.min(15, seconds)}, s-maxage=${seconds}, stale-while-revalidate=${seconds}` } });
