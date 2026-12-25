/**
 * Bars of the assets that trade on Stellar: from Kraken when the token is listed there, because that market
 * moves every second, and from Stellar's own trades otherwise. Horizon limits this call per address, so the server asks once and
 * shares the answer with everyone. Only listed assets can be requested.
 */
import { NextResponse, type NextRequest } from "next/server";
import { assetOf, XLM, type Asset } from "@/lib/assets";
import { candlesFromTrades, DataError, readCandles, TIMEFRAMES, type Timeframe } from "@/lib/horizon";
import { shared } from "@/lib/server/cache";
import { krakenCandles } from "@/lib/server/kraken";
import type { Candle } from "@/lib/trade/book";

/** Horizon answers 100 of these calls in five minutes. The live price moves the newest bar in between. */
const fresh = (tf: Timeframe) => (tf.sec <= 60 ? 20 : tf.sec === 3_600 ? 120 : 60);

/** Refused calls count towards the limit too, so after a refusal nothing is asked for a while. */
const PAUSE_MS = 150_000;
let pausedUntil = 0;

async function read(asset: Asset, tf: Timeframe) {
  try {
    if (Date.now() < pausedUntil) throw new DataError("Stellar is paused", 429);
    return await readCandles("mainnet", asset, tf.sec);
  } catch (e) {
    if (e instanceof DataError && e.status === 429 && Date.now() >= pausedUntil) pausedUntil = Date.now() + PAUSE_MS;
    if (tf.sec > 900) throw e;
    return candlesFromTrades("mainnet", asset, tf.sec);
  }
}

const MESSAGE = "Prices on Stellar are not available right now. They will return in a minute.";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("asset") ?? "";
  const asset = id === XLM.id ? XLM : assetOf("mainnet", id);
  const tf = TIMEFRAMES.find((t) => t.id === req.nextUrl.searchParams.get("tf"));
  if (!asset?.stellar || asset.id === "USDC" || !tf) return NextResponse.json({ error: "Unknown asset or timeframe." }, { status: 400 });
  if (asset.kraken) {
    const rows = await krakenCandles(asset.kraken, tf.sec).catch(() => null);
    if (rows) return answer(rows, 5);
  }
  const seconds = fresh(tf);
  try {
    return answer(await shared(["stellar", asset.id, tf.id], seconds, () => read(asset, tf)), seconds);
  } catch {
    return NextResponse.json({ error: MESSAGE }, { status: 503 });
  }
}

const answer = (rows: Candle[], seconds: number) => NextResponse.json(rows, { headers: { "cache-control": `public, max-age=5, s-maxage=${seconds}, stale-while-revalidate=${seconds}` } });
