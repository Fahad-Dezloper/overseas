/** Read-only calls to Stellar's public Horizon API. */
import type { Asset } from "./assets";
import { NETWORKS, type NetworkId } from "./config";
import { mergeCandles, parseBook, type Book, type Candle } from "./trade/book";

/** Thrown for every failed read, with a sentence that can be shown as is. */
export class DataError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export async function getJson<T>(url: string, source: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new DataError("You are offline.");
    throw new DataError(e instanceof Error && e.name === "TimeoutError" ? `${source} took too long to answer.` : `${source} could not be reached.`);
  }
  if (res.status === 503 && url.startsWith("/")) throw new DataError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `${source} is not available right now.`, 503);
  if (res.status === 429) throw new DataError(`${source} is limiting requests. Prices will return in a minute.`, 429);
  if (!res.ok) throw new DataError(`${source} returned an error (${res.status}).`, res.status);
  try {
    return (await res.json()) as T;
  } catch {
    throw new DataError(`${source} sent an answer that could not be read.`);
  }
}

const get = <T>(n: NetworkId, path: string, params: Record<string, string | number> = {}) =>
  getJson<T>(`${NETWORKS[n].horizonUrl}${path}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`, "Stellar");

type OnChain = { code: string; issuer?: string };
const assetType = (code: string) => (code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12");
const assetParams = (prefix: string, a: OnChain): Record<string, string> =>
  a.issuer ? { [`${prefix}_asset_type`]: assetType(a.code), [`${prefix}_asset_code`]: a.code, [`${prefix}_asset_issuer`]: a.issuer } : { [`${prefix}_asset_type`]: "native" };
const canonical = (a: OnChain) => (a.issuer ? `${a.code}:${a.issuer}` : "native");

function onChain(a: Asset): OnChain {
  if (!a.stellar) throw new DataError(`${a.code} does not trade on Stellar.`);
  return a.stellar;
}

interface Page<T> {
  _embedded: { records: T[] };
}

export async function fetchBook(n: NetworkId, a: Asset, limit = 20): Promise<Book> {
  return parseBook(await get(n, "/order_book", bookParams(n, a, limit)));
}

export interface MarketTrade {
  id: string;
  time: number;
  price: number;
  size: number;
  usd: number;
  /** The side that took the price: green when someone bought the asset. */
  buy: boolean;
}

/** Trades below one cent are automated dust and are left out. */
export const DUST_USD = 0.01;

interface RawTrade {
  id: string;
  ledger_close_time: string;
  base_amount: string;
  counter_amount: string;
  price: { n: string; d: string };
  base_is_seller: boolean;
}

const readTrade = (r: RawTrade): MarketTrade => ({
  id: r.id,
  time: Date.parse(r.ledger_close_time) / 1000,
  price: Number(r.price.n) / Number(r.price.d),
  size: Number(r.base_amount),
  usd: Number(r.counter_amount),
  // Horizon's "seller" is the offer that was waiting in the book, so the taker did the opposite.
  buy: r.base_is_seller,
});

const bookParams = (n: NetworkId, a: Asset, limit: number) => ({ ...assetParams("selling", onChain(a)), ...assetParams("buying", NETWORKS[n].usdc), limit });
const tradeParams = (n: NetworkId, a: Asset) => ({ ...assetParams("base", onChain(a)), ...assetParams("counter", NETWORKS[n].usdc) });

/** Horizon pushes a message with every ledger that changed something. The browser reconnects by itself. */
function stream<T extends object>(n: NetworkId, path: string, params: Record<string, string | number>, onData: (d: T) => void): () => void {
  const source = new EventSource(`${NETWORKS[n].horizonUrl}${path}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`);
  source.onmessage = (e: MessageEvent<string>) => {
    let d: unknown;
    try {
      d = JSON.parse(e.data);
    } catch {
      return;
    }
    if (d && typeof d === "object") onData(d as T); // greetings are plain strings
  };
  return () => source.close();
}

export const streamBook = (n: NetworkId, a: Asset, limit: number, onBook: (b: Book) => void) => stream<Parameters<typeof parseBook>[0]>(n, "/order_book", bookParams(n, a, limit), (d) => d.bids && onBook(parseBook(d)));
export const streamTrades = (n: NetworkId, a: Asset, onTrade: (t: MarketTrade) => void) =>
  stream<RawTrade>(n, "/trades", { ...tradeParams(n, a), cursor: "now" }, (d) => {
    const t = readTrade(d);
    if (t.usd >= DUST_USD) onTrade(t);
  });

async function tradePage(n: NetworkId, a: Asset, limit: number, cursor?: string) {
  const { records } = (await get<Page<RawTrade & { paging_token: string }>>(n, "/trades", { ...tradeParams(n, a), order: "desc", limit, ...(cursor ? { cursor } : {}) }))._embedded;
  return { trades: records.map(readTrade).filter((t) => t.usd >= DUST_USD), next: records.length === limit ? records.at(-1)!.paging_token : undefined };
}

export const fetchTrades = async (n: NetworkId, a: Asset): Promise<MarketTrade[]> => (await tradePage(n, a, 100)).trades;

export const TIMEFRAMES = [
  { id: "1m", sec: 60 },
  { id: "5m", sec: 300 },
  { id: "15m", sec: 900 },
  { id: "1H", sec: 3_600 },
  { id: "4H", sec: 14_400 },
  { id: "1D", sec: 86_400 },
] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** Bars of the real market, oldest first, through this app's own cached endpoint. */
export const fetchCandles = (a: Asset, tf: Timeframe["id"]) => getJson<Candle[]>(`/api/stellar/candles?${new URLSearchParams({ asset: a.id, tf })}`, "Stellar");

/** Bars oldest first, straight from Horizon. It has no 4 h bars, so those are built from 1 h bars. */
export async function readCandles(n: NetworkId, a: Asset, seconds: number, limit = 200): Promise<Candle[]> {
  const res = seconds === 14_400 ? 3_600 : seconds;
  const page = await get<Page<{ timestamp: string; open: string; high: string; low: string; close: string; counter_volume: string }>>(n, "/trade_aggregations", {
    ...assetParams("base", onChain(a)),
    ...assetParams("counter", NETWORKS[n].usdc),
    resolution: res * 1000,
    order: "desc",
    limit,
  });
  const rows = page._embedded.records
    .map((r) => ({ time: Number(r.timestamp) / 1000, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close), volume: Number(r.counter_volume) }))
    .reverse();
  return res === seconds ? rows : mergeCandles(rows, seconds);
}

/** Short bars built from the latest trades. Reaches back less far than `readCandles`, but has its own, wider limit. */
export async function candlesFromTrades(n: NetworkId, a: Asset, seconds: number, pages = 4): Promise<Candle[]> {
  const all: MarketTrade[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < pages; i++) {
    const p = await tradePage(n, a, 200, cursor);
    all.push(...p.trades);
    if (!(cursor = p.next)) break;
  }
  return mergeCandles(all.reverse().map((t) => ({ time: Math.floor(t.time), open: t.price, high: t.price, low: t.price, close: t.price, volume: t.usd })), seconds);
}

export interface PathQuote {
  received: string;
  /** Tokens in between, in order. */
  path: OnChain[];
}

/** Best Stellar route that spends exactly `amount` of `from`. Null when nothing can fill it. */
export async function fetchPath(n: NetworkId, from: Asset, to: Asset, amount: string): Promise<PathQuote | null> {
  const want = onChain(to);
  const page = await get<Page<{ destination_amount: string; destination_asset_type: string; destination_asset_code?: string; destination_asset_issuer?: string; path: { asset_code?: string; asset_issuer?: string }[] }>>(
    n,
    "/paths/strict-send",
    { ...assetParams("source", onChain(from)), source_amount: amount, destination_assets: canonical(want) },
  );
  const best = page._embedded.records
    .filter((r) => (want.issuer ? r.destination_asset_code === want.code && r.destination_asset_issuer === want.issuer : r.destination_asset_type === "native"))
    .sort((x, y) => Number(y.destination_amount) - Number(x.destination_amount))[0];
  return best ? { received: best.destination_amount, path: best.path.map((p) => ({ code: p.asset_code ?? "XLM", issuer: p.asset_issuer })) } : null;
}

export interface RawOffer {
  id: string;
  selling: { asset_type: string; asset_code?: string; asset_issuer?: string };
  buying: { asset_type: string; asset_code?: string; asset_issuer?: string };
  amount: string;
  price_r: { n: number; d: number };
  last_modified_time: string | null;
}

export async function fetchOffers(n: NetworkId, address: string): Promise<RawOffer[]> {
  return (await get<Page<RawOffer>>(n, `/accounts/${address}/offers`, { limit: 200 }).catch(emptyIfMissing<RawOffer>))._embedded.records;
}

export interface RawOperation {
  id: string;
  type: string;
  created_at: string;
  transaction_hash: string;
  transaction_successful: boolean;
  [k: string]: unknown;
}

export async function fetchOperations(n: NetworkId, address: string): Promise<RawOperation[]> {
  return (await get<Page<RawOperation>>(n, `/accounts/${address}/operations`, { order: "desc", limit: 50 }).catch(emptyIfMissing<RawOperation>))._embedded.records;
}

/** An account that was never funded has no records; that is not an error. */
function emptyIfMissing<T>(e: unknown): Page<T> {
  if (e instanceof DataError && e.status === 404) return { _embedded: { records: [] } };
  throw e;
}

interface RawBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  selling_liabilities?: string;
  limit?: string;
  is_authorized?: boolean;
}

export interface AccountBalance {
  code: string;
  issuer?: string;
  /** Everything held, as Horizon writes it. */
  balance: string;
  /** What is left after open orders, and for XLM after the account reserve. */
  available: string;
  frozen: boolean;
}

export interface Account {
  exists: boolean;
  balances: AccountBalance[];
}

const BASE_RESERVE = 0.5;

export async function fetchAccount(n: NetworkId, address: string): Promise<Account> {
  let raw: { balances: RawBalance[]; subentry_count: number; num_sponsoring?: number; num_sponsored?: number };
  try {
    raw = await get(n, `/accounts/${address}`);
  } catch (e) {
    if (e instanceof DataError && e.status === 404) return { exists: false, balances: [] };
    throw e;
  }
  const reserve = (2 + raw.subentry_count + (raw.num_sponsoring ?? 0) - (raw.num_sponsored ?? 0)) * BASE_RESERVE;
  return {
    exists: true,
    balances: raw.balances
      .filter((b) => b.asset_type === "native" || b.asset_code)
      .map((b) => {
        const native = b.asset_type === "native";
        const free = Number(b.balance) - Number(b.selling_liabilities ?? 0) - (native ? reserve : 0);
        const locked = native || Number(b.selling_liabilities ?? 0) > 0;
        return { code: b.asset_code ?? "XLM", issuer: b.asset_issuer, balance: b.balance, available: locked ? Math.max(0, free).toFixed(7) : b.balance, frozen: b.is_authorized === false };
      }),
  };
}

export const balanceOf = (acc: Account | undefined, a: Asset): AccountBalance | undefined => acc?.balances.find((b) => (a.stellar?.issuer ? b.code === a.stellar.code && b.issuer === a.stellar.issuer : !b.issuer && a.id === "XLM"));
