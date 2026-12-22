/**
 * Offline data source that mirrors the API's endpoints and JSON shapes. Used when
 * NEXT_PUBLIC_DATA_SOURCE=mock so the terminal runs with no backend. Every value is generated
 * and the UI labels it "Demo data".
 */
import { instrumentOf, rankQuotes, type Side, type SwapQuote, type VenueId } from "@orbitfx/sdk";
import { ROUND_SECONDS } from "../config";
import type { Api, ApiArbReport, ApiCandle, ApiMarket, ApiTrade } from "./types";

const BASE: Record<string, number> = { XAU: 2648.4, EUR: 1.07012, MXN: 1 / 17.862, ARS: 1 / 1631.5, XLM: 0.11065 };
const VOL: Record<string, number> = { XAU: 0.0009, EUR: 0.00025, MXN: 0.0006, ARS: 0.0004, XLM: 0.003 };
const CFG: Record<string, { lev: number; open: number; close: number }> = {
  XAU: { lev: 20, open: 6, close: 6 },
  EUR: { lev: 25, open: 3, close: 3 },
  MXN: { lev: 10, open: 5, close: 5 },
  ARS: { lev: 3, open: 10, close: 10 },
  XLM: { lev: 10, open: 8, close: 8 },
};
const P = 1e14;
const BOT = "GCQ5UQ5PFF5OFSZI47RH2OFKIUULZ3O4CTEDWCXLRZMC33EP34EQTGTU";

/** Deterministic pseudo-random in [0,1) from an integer seed. */
function rand(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const seedOf = (m: string) => [...m].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);

/** Oracle round price at round index k (a seeded random walk anchored at BASE). */
function roundPrice(market: string, k: number): number {
  const s = seedOf(market);
  let logp = 0;
  // Walk from a fixed anchor 2000 rounds back so the series is stable between calls.
  const anchor = Math.floor(k / 2000) * 2000;
  for (let i = anchor - 2000; i <= k; i++) logp += (rand(s + i) - 0.5) * 2 * VOL[market]! + Math.sin(i / 97) * VOL[market]! * 0.05;
  return BASE[market]! * Math.exp(logp);
}

const nowRound = () => Math.floor(Date.now() / 1000 / ROUND_SECONDS);
const dec = (n: number) => BigInt(Math.round(n)).toString();
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 120));

function rounds(market: string, count: number) {
  const k = nowRound();
  const out: { ts: number; price: string }[] = [];
  for (let i = k - count + 1; i <= k; i++) out.push({ ts: i * ROUND_SECONDS, price: dec(roundPrice(market, i) * P) });
  return out;
}

function markets(): ApiMarket[] {
  const k = nowRound();
  return Object.keys(BASE).map((id, i) => {
    const long = 2_000 + Math.floor(rand(k + i) * 9_000);
    const short = 1_500 + Math.floor(rand(k + i + 99) * 7_000);
    const c = CFG[id]!;
    return {
      id,
      display: id,
      fxHours: id !== "XLM",
      stellarToken: null,
      config: {
        borrow_rate: "3170979198",
        close_fee_bps: c.close,
        enabled: true,
        funding_factor: "15854895991",
        liquidation_fee_bps: 50,
        maintenance_margin_bps: Math.max(40, Math.round(10_000 / c.lev / 4)),
        max_leverage: c.lev,
        max_oi_long: "2500000000000",
        max_oi_short: "2500000000000",
        max_profit_bps: 90_000,
        min_collateral: "100000000",
        open_fee_bps: c.open,
      },
      quote: { status: "live", price: dec(roundPrice(id, k) * P), ts: k * ROUND_SECONDS },
      openInterest: { long: dec(long * 1e7), short: dec(short * 1e7) },
      utilizationBps: String(Math.round(((long + short) / 500_000) * 10_000)),
      borrowAprBps: 4,
      fundingAprBps: Math.round(((long - short) / (long + short)) * 5000),
      lastFillPrice: dec(roundPrice(id, k - 1) * P),
    };
  });
}

function candles(market: string, tf: string, limit = 200): ApiCandle[] {
  const sec = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 }[tf] ?? 300;
  const per = sec / ROUND_SECONDS;
  const count = Math.min(limit * per, 2000);
  const rs = rounds(market, count);
  const out: ApiCandle[] = [];
  for (const r of rs) {
    const t = Math.floor(r.ts / sec) * sec;
    const last = out.at(-1);
    if (last && last.t === t) {
      if (BigInt(r.price) > BigInt(last.h)) last.h = r.price;
      if (BigInt(r.price) < BigInt(last.l)) last.l = r.price;
      last.c = r.price;
      last.n++;
    } else out.push({ t, o: r.price, h: r.price, l: r.price, c: r.price, n: 1 });
  }
  return out;
}

function trades(market?: string, limit = 50): ApiTrade[] {
  const k = nowRound();
  const ids = market ? [market] : Object.keys(BASE);
  const out: ApiTrade[] = [];
  for (let j = 0; out.length < limit && j < 400; j++) {
    const m = ids[j % ids.length]!;
    const r = k - Math.floor(j / 2);
    const long = rand(j * 7 + r) > 0.45;
    const kind = rand(j * 13 + r) > 0.6 ? "close" : "open";
    const price = roundPrice(m, r);
    out.push({
      event_id: `mock-${r}-${j}`,
      ts: r * ROUND_SECONDS + 20 + (j % 7) * 9,
      tx: "0".repeat(64),
      kind,
      position_id: String(1000 + j),
      trader: BOT,
      market: m,
      is_long: long ? 1 : 0,
      size: dec((50 + Math.floor(rand(j) * 950)) * 1e7),
      price: dec(price * P),
      pnl: kind === "close" ? dec((rand(j + 5) - 0.5) * 40 * 1e7) : null,
      fees: dec(0.3 * 1e7),
    });
  }
  return out;
}

const ARB: ApiArbReport[] = [
  { pivot: "EURC", maxProfitableSize: 0, best: { size: 10, received: 9.9954, profit: -0.0046, returnBps: -4.6, path: ["EURC"] }, quotes: [] },
  { pivot: "XLM", maxProfitableSize: 0, best: { size: 10, received: 9.9921, profit: -0.0079, returnBps: -7.9, path: ["XLM"] }, quotes: [] },
  { pivot: "CETES", maxProfitableSize: 0, best: { size: 50, received: 49.91, profit: -0.09, returnBps: -18, path: ["CETES"] }, quotes: [] },
  { pivot: "PYUSD", maxProfitableSize: 0, best: { size: 100, received: 99.95, profit: -0.05, returnBps: -5, path: ["PYUSD"] }, quotes: [] },
];
for (const r of ARB) {
  r.quotes = [10, 50, 100, 500, 1000, 5000].map((size, i) => {
    const bps = r.best!.returnBps - i * 2.4;
    return { size, received: size * (1 + bps / 1e4), profit: (size * bps) / 1e4, returnBps: bps, path: r.best!.path };
  });
}

/** Demo price per unit, only for running the UI without a backend. */
const DEMO_USD: Record<string, number> = { XAU: 3580, EUR: 1.07, GBP: 1.28, JPY: 0.0062, MXN: 0.05, BRL: 0.176, CETES: 0.06, USTRY: 1.12, PYUSD: 1, XLM: 0.111 };

function swapQuote(id: string, side: Side, amount: string): SwapQuote {
  const instrument = instrumentOf(id)!;
  const usd = DEMO_USD[id] ?? 1;
  const fair = side === "buy" ? Number(amount) / usd : Number(amount) * usd;
  const quotes = instrument.tokens.flatMap((t) =>
    ([t.stellar && "stellar-dex", t.near && "near-intents", t.lifi && "lifi"].filter(Boolean) as VenueId[]).map((venue, i) => {
      const out = fair * (venue === "stellar-dex" ? 0.9995 : 0.997 - i * 0.0004);
      return { venue, via: [], token: { symbol: t.symbol, chain: t.chain }, amountOut: out.toFixed(7), minOut: (out * 0.99).toFixed(7), gasUsd: 0, etaSeconds: venue === "stellar-dex" ? 6 : 34, signatures: 1, needsEvmWallet: side === "sell" && t.chain !== "stellar" };
    }),
  );
  return { instrument: id, side, amountIn: amount, quotedAt: new Date().toISOString(), reference: { usd, timestamp: Date.now() / 1000 }, referenceOk: true, routes: rankQuotes(quotes, side, Number(amount), usd), unavailable: [], execution: "quote-only" };
}

export const mockApi: Api = {
  kind: "mock",
  health: () =>
    wait({
      ok: true,
      network: "testnet",
      contracts: {},
      indexer: { cursorLedger: 0, latestLedger: 0, lagLedgers: 0, lastError: null },
      priceAgeSeconds: {},
      units: { priceDecimals: 14, usdcDecimals: 7 },
    }),
  markets: () => wait(markets()),
  prices: (market, limit = 100) => wait({ market, rounds: rounds(market, limit).reverse() }),
  candles: (market, tf, limit) => wait({ market, tf, source: "demo data", candles: candles(market, tf, limit) }),
  positions: (address) => wait({ trader: address, open: [], closed: [] }),
  orders: (address) => wait({ trader: address, orders: [] }),
  trades: (market, limit) => wait({ trades: trades(market, limit) }),
  vault: () =>
    wait({
      assets: "5000884126638",
      nav: "5000895744251",
      reserved: "144646020000",
      total_shares: "5000000000000000000",
      trader_pnl: "-11617613",
      sharePrice: 1.000179,
      utilizationOfAssets: 0.0289,
      aprEstimate: 0.084,
      aprWindowHours: 26,
      trades24h: 412,
    }),
  swapQuote: (instrument, side, amount) => wait(swapQuote(instrument, side, amount)),
  arb: () => wait({ scannedAt: new Date().toISOString(), network: "mainnet" as const, reports: ARB, error: null, note: "Demo data." }),
};
