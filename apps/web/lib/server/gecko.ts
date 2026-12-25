/** Server-side reader of GeckoTerminal's public API, with a shared cache. */
import type { Asset } from "../assets";
import type { BaseChart, BasePrice } from "../gecko";
import { DataError, DUST_USD, getJson, type MarketTrade } from "../horizon";
import { dayStats, mergeCandles, type Candle } from "../trade/book";
import { shared } from "./cache";
import { krakenCandles } from "./kraken";

const API = "https://api.geckoterminal.com/api/v2";
/** GeckoTerminal counts calls per address, so one refusal pauses every request to it. */
let pausedUntil = 0;

async function read<T>(path: string): Promise<T> {
  if (Date.now() < pausedUntil) throw new Error("GeckoTerminal is paused");
  try {
    return await getJson<T>(`${API}${path}`, "GeckoTerminal");
  } catch (e) {
    if (e instanceof DataError && e.status === 429) pausedUntil = Date.now() + 30_000;
    throw e;
  }
}

const cached = <T>(path: string, seconds: number): Promise<T> => shared(["gecko", path], seconds, () => read<T>(path));

const num = (v: string | null | undefined) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

/** Bars the daily change is measured from, the same as on the Spot screen, so both show one number. */
const QUARTER = 900;

async function krakenDay(a: Asset): Promise<Partial<BasePrice>> {
  if (!a.kraken) return {};
  const rows = await krakenCandles(a.kraken, QUARTER).catch(() => []);
  const { changePct, volume } = dayStats(rows, Date.now() / 1000, QUARTER);
  return changePct === null ? {} : { changePct, volume };
}

/** Prices and daily figures by asset id. One call for every token. */
export async function basePrices(assets: Asset[]): Promise<Record<string, BasePrice>> {
  const addrs = assets.map((a) => a.base!.address.toLowerCase());
  const r = await cached<{ data: { attributes: { token_prices: Record<string, string>; h24_volume_usd?: Record<string, string>; h24_price_change_percentage?: Record<string, string> } } }>(
    `/simple/networks/base/token_price/${addrs.join(",")}?include_24hr_price_change=true&include_24hr_vol=true`,
    120,
  );
  const a = r.data.attributes;
  const days = await Promise.all(assets.map(krakenDay));
  return Object.fromEntries(assets.map((x, i) => [x.id, { price: num(a.token_prices[addrs[i]!]), changePct: num(a.h24_price_change_percentage?.[addrs[i]!]), volume: num(a.h24_volume_usd?.[addrs[i]!]), ...days[i] }]));
}

/** Series read upstream. Longer bars are built from these, so a new timeframe costs no extra call. */
const SERIES = [
  { from: 86_400, path: "day?aggregate=1&limit=200", ttl: 900 },
  { from: 3_600, path: "hour?aggregate=1&limit=800", ttl: 300 },
  { from: 300, path: "minute?aggregate=5&limit=600", ttl: 120 },
  { from: 0, path: "minute?aggregate=1&limit=600", ttl: 45 },
];

/** Bars oldest first. Kraken where the token trades there, because it is live. The pool on Base otherwise. */
export async function baseCandles(a: Asset, seconds: number): Promise<BaseChart> {
  if (a.kraken) {
    const rows = await krakenCandles(a.kraken, seconds).catch(() => null);
    if (rows) return { source: "kraken", rows };
  }
  return { source: "pool", rows: await poolCandles(a, seconds) };
}

/** Latest trades in the pool, newest first. */
export async function poolTrades(a: Asset): Promise<MarketTrade[]> {
  const token = a.base!.address.toLowerCase();
  const r = await cached<{ data: { id: string; attributes: { block_timestamp: string; from_token_address: string; to_token_address: string; from_token_amount: string; to_token_amount: string } }[] }>(`/networks/base/pools/${a.base!.pool}/trades`, 20);
  return r.data
    .map(({ id, attributes: t }) => {
      const buy = t.to_token_address.toLowerCase() === token;
      const size = Number(buy ? t.to_token_amount : t.from_token_amount);
      const usd = Number(buy ? t.from_token_amount : t.to_token_amount); // USDC is the other side of every listed pool
      return { id, time: Date.parse(t.block_timestamp) / 1000, price: usd / size, size, usd, buy };
    })
    .filter((t) => t.usd >= DUST_USD && Number.isFinite(t.price));
}

/** Prices in USDC, the other token of every listed pool, so the chart agrees with what orders are quoted. */
async function poolCandles(a: Asset, seconds: number): Promise<Candle[]> {
  const s = SERIES.find((x) => seconds >= x.from)!;
  const r = await cached<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/networks/base/pools/${a.base!.pool}/ohlcv/${s.path}&currency=token&token=${a.base!.address}`, s.ttl);
  const rows = r.data.attributes.ohlcv_list.map((c) => ({ time: c[0]!, open: c[1]!, high: c[2]!, low: c[3]!, close: c[4]!, volume: c[5]! })).sort((x, y) => x.time - y.time);
  return mergeCandles(rows, seconds); // also removes repeated timestamps, which the chart rejects
}
