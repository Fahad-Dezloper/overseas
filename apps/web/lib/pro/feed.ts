/**
 * Live Hyperliquid data, straight from its public API. One socket is shared by the whole page and
 * closed shortly after nothing listens. Read-only: there is no code here that can place an order.
 */
import type { OrderBook, PerpSpec } from "@orbitfx/sdk";

const REST = "https://api.hyperliquid.xyz/info";
const WS = "wss://api.hyperliquid.xyz/ws";

export interface MarketStats {
  mark: number;
  oracle: number;
  mid: number;
  change: number;
  volume: number;
  /** USDC value of open positions. */
  openInterest: number;
  /** Hourly funding rate; positive means longs pay shorts. */
  funding: number;
}

export interface Trade {
  id: number;
  buy: boolean;
  px: number;
  sz: number;
  /** Unix seconds. */
  ts: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

interface RawCtx {
  funding: string;
  openInterest: string;
  prevDayPx: string;
  dayNtlVlm: string;
  oraclePx: string;
  markPx: string;
  midPx: string | null;
}
interface RawCandle {
  t: number;
  o: string;
  h: string;
  l: string;
  c: string;
}
interface RawBook {
  levels: [{ px: string; sz: string }[], { px: string; sz: string }[]];
}
interface RawTrade {
  tid: number;
  side: "A" | "B";
  px: string;
  sz: string;
  time: number;
}

export function parseStats(c: RawCtx): MarketStats {
  const mark = Number(c.markPx);
  return {
    mark,
    oracle: Number(c.oraclePx),
    mid: Number(c.midPx ?? c.markPx),
    change: mark / Number(c.prevDayPx) - 1,
    volume: Number(c.dayNtlVlm),
    openInterest: Number(c.openInterest) * mark,
    funding: Number(c.funding),
  };
}
const level = (l: { px: string; sz: string }) => ({ px: Number(l.px), sz: Number(l.sz) });
const parseBook = (b: RawBook): OrderBook => ({ bids: b.levels[0].map(level), asks: b.levels[1].map(level) });
const parseTrade = (t: RawTrade): Trade => ({ id: t.tid, buy: t.side === "B", px: Number(t.px), sz: Number(t.sz), ts: Math.floor(t.time / 1000) });
const parseCandle = (c: RawCandle): Candle => ({ time: Math.floor(c.t / 1000), open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c) });

async function info<T>(body: object): Promise<T> {
  const res = await fetch(REST, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(res.status === 429 ? "Hyperliquid is limiting requests from this network. Try again in a minute." : `Hyperliquid answered ${res.status}`);
  return (await res.json()) as T;
}

/** Specs and day stats of every trade.xyz market, by coin. */
export async function fetchMarkets(): Promise<Record<string, { spec: PerpSpec; stats: MarketStats }>> {
  const [meta, ctxs] = await info<[{ universe: { name: string; szDecimals: number; maxLeverage: number; deployerFeeScale?: string; growthMode?: string; isDelisted?: boolean }[] }, RawCtx[]]>({ type: "metaAndAssetCtxs", dex: "xyz" });
  return Object.fromEntries(
    meta.universe.flatMap((u, i) =>
      u.isDelisted
        ? []
        : [[u.name, { spec: { maxLeverage: u.maxLeverage, szDecimals: u.szDecimals, deployerFeeScale: Number(u.deployerFeeScale ?? 1), growthMode: u.growthMode === "enabled" }, stats: parseStats(ctxs[i]!) }]],
    ),
  );
}

export async function fetchCandles(coin: string, interval: string, seconds: number, count = 300): Promise<Candle[]> {
  const endTime = Date.now();
  return (await info<RawCandle[]>({ type: "candleSnapshot", req: { coin, interval, startTime: endTime - count * seconds * 1000, endTime } })).map(parseCandle);
}

// ---- shared socket

type Handler = (data: never) => void;
interface Sub {
  subscription: object;
  match: (channel: string, data: never) => boolean;
  handlers: Set<Handler>;
}

export type FeedStatus = "connecting" | "live" | "offline";

const subs = new Map<string, Sub>();
const statusListeners = new Set<() => void>();
let socket: WebSocket | null = null;
let status: FeedStatus = "connecting";
let retry = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let heartbeat: ReturnType<typeof setInterval> | undefined;
let lastMessage = 0;

function setStatus(s: FeedStatus) {
  if (s === status) return;
  status = s;
  statusListeners.forEach((f) => f());
}
export const feedStatus = {
  get: () => status,
  subscribe: (f: () => void) => {
    statusListeners.add(f);
    return () => void statusListeners.delete(f);
  },
};

const send = (ws: WebSocket, method: string, subscription?: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ method, subscription }));

function connect() {
  clearTimeout(timer);
  const ws = new WebSocket(WS);
  socket = ws;
  ws.onopen = () => {
    lastMessage = Date.now();
    subs.forEach((s) => send(ws, "subscribe", s.subscription));
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      // The server answers pings, so 40 silent seconds means the connection is dead.
      if (Date.now() - lastMessage > 40_000) ws.close();
      else send(ws, "ping");
    }, 15_000);
  };
  ws.onmessage = (e: MessageEvent<string>) => {
    lastMessage = Date.now();
    const m = JSON.parse(e.data) as { channel: string; data: never };
    if (m.channel === "pong" || m.channel === "subscriptionResponse") return;
    retry = 0;
    setStatus("live");
    subs.forEach((s) => s.match(m.channel, m.data) && s.handlers.forEach((h) => h(m.data)));
  };
  ws.onclose = () => {
    if (socket !== ws) return; // replaced or closed on purpose
    clearInterval(heartbeat);
    socket = null;
    setStatus("offline");
    timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
  };
}

function disconnect() {
  const old = socket;
  socket = null;
  clearInterval(heartbeat);
  clearTimeout(timer);
  old?.close();
  status = "connecting";
}

function listen<T>(key: string, subscription: object, match: (channel: string, data: never) => boolean, handler: (data: T) => void): () => void {
  clearTimeout(idle);
  let s = subs.get(key);
  if (!s) {
    subs.set(key, (s = { subscription, match, handlers: new Set() }));
    if (socket) send(socket, "subscribe", subscription);
  }
  s.handlers.add(handler as Handler);
  if (!socket && status !== "offline") connect(); // when offline, the retry timer reconnects
  return () => {
    s.handlers.delete(handler as Handler);
    if (s.handlers.size > 0 || subs.get(key) !== s) return;
    subs.delete(key);
    if (socket) send(socket, "unsubscribe", subscription);
    // Wait before closing: changing market drops every listener and adds new ones at once.
    if (subs.size === 0) idle = setTimeout(disconnect, 5_000);
  };
}

export const onBook = (coin: string, f: (b: OrderBook) => void) =>
  listen<RawBook>(`book:${coin}`, { type: "l2Book", coin }, (ch, d: { coin: string }) => ch === "l2Book" && d.coin === coin, (d) => f(parseBook(d)));

export const onStats = (coin: string, f: (s: MarketStats) => void) =>
  listen<{ ctx: RawCtx }>(`ctx:${coin}`, { type: "activeAssetCtx", coin }, (ch, d: { coin: string }) => ch === "activeAssetCtx" && d.coin === coin, (d) => f(parseStats(d.ctx)));

export const onTrades = (coin: string, f: (t: Trade[]) => void) =>
  listen<RawTrade[]>(`trades:${coin}`, { type: "trades", coin }, (ch, d: { coin: string }[]) => ch === "trades" && d[0]?.coin === coin, (d) => f(d.map(parseTrade)));

export const onCandle = (coin: string, interval: string, f: (c: Candle) => void) =>
  listen<RawCandle>(`candle:${coin}:${interval}`, { type: "candle", coin, interval }, (ch, d: { s: string; i: string }) => ch === "candle" && d.s === coin && d.i === interval, (d) => f(parseCandle(d)));
