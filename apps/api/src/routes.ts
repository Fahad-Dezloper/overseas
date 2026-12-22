/** REST routes. Amounts and prices are decimal strings in the contracts' fixed-point units. */
import { MARKETS, PRICE_DECIMALS, TESTNET, USDC_DECIMALS } from "@orbitfx/sdk";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { arbJson, type ArbScanner } from "./arb.js";
import { buildCandles, TIMEFRAMES } from "./candles.js";
import type { Faucet } from "./faucet.js";
import { config } from "./config.js";
import type { Db } from "./db.js";
import type { Indexer } from "./indexer.js";
import { toJson } from "./json.js";
import { BadRequest, type SwapService } from "./swap/index.js";
import { aprEstimate, livePosition, markets, sharePrice, vault } from "./live.js";

const MARKET_IDS = new Set(MARKETS.map((m) => m.id));
/**
 * Every market, order, position and trade row names the venue it lives on, so another venue can
 * be indexed into the same responses later. Prices and candles are oracle rounds, not venue data.
 */
export const VENUE = "orbitfx-soroban";
const tag = <T extends object>(rows: T[]) => rows.map((r) => ({ venue: VENUE, ...r }));
const limitOf = (v: string | undefined, def: number, max: number) => Math.min(Math.max(Number(v) || def, 1), max);

export function routes(db: Db, indexer: Indexer, arb: ArbScanner, faucet: Faucet, swap: SwapService): Hono {
  const app = new Hono();
  app.use("*", cors());
  app.onError((err, c) => c.json({ error: err.message }, err instanceof BadRequest ? 400 : 502));

  app.get("/health", (c) => {
    const now = Math.floor(Date.now() / 1000);
    const prices = Object.fromEntries(
      MARKETS.map((m) => {
        const row = db.prepare("SELECT MAX(ts) AS ts FROM prices WHERE market = ?").get(m.id) as { ts: number | null };
        return [m.id, row.ts ? now - row.ts : null];
      }),
    );
    const lag = indexer.latestLedger ? indexer.latestLedger - indexer.cursorLedger : null;
    return c.json({
      ok: !indexer.lastError && lag !== null && lag < 60,
      network: "testnet",
      contracts: config.contracts,
      indexer: { cursorLedger: indexer.cursorLedger, latestLedger: indexer.latestLedger, lagLedgers: lag, lastError: indexer.lastError ?? null },
      priceAgeSeconds: prices,
      units: { priceDecimals: PRICE_DECIMALS, usdcDecimals: USDC_DECIMALS },
    });
  });

  app.get("/bots", (c) => c.json({ note: "Scripted testnet market-activity accounts, not users", bots: TESTNET.bots }));

  app.post("/faucet", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { address?: unknown };
    const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const res = await faucet.send(body.address, ip);
    return c.json(res.body, res.status as 200);
  });

  /** Live mainnet prices for Stellar USDC <-> instrument, best first. Quote-only. */
  app.get("/swap/quote", async (c) => c.json(await swap.quote((c.req.query("instrument") ?? "").toUpperCase(), c.req.query("side") ?? "buy", c.req.query("amount") ?? "")));

  app.get("/arb", (c) => c.json(arbJson(arb.snapshot)));

  app.get("/markets", async (c) => c.json(toJson(tag(await markets()))));

  app.get("/prices/:market", (c) => {
    const market = c.req.param("market").toUpperCase();
    if (!MARKET_IDS.has(market)) return c.json({ error: "unknown market" }, 404);
    const rows = db.prepare("SELECT ts, price FROM prices WHERE market = ? ORDER BY ts DESC LIMIT ?").all(market, limitOf(c.req.query("limit"), 100, 2000));
    return c.json({ market, rounds: rows });
  });

  app.get("/candles/:market", (c) => {
    const market = c.req.param("market").toUpperCase();
    const tf = c.req.query("tf") ?? "5m";
    const seconds = TIMEFRAMES[tf];
    if (!MARKET_IDS.has(market)) return c.json({ error: "unknown market" }, 404);
    if (!seconds) return c.json({ error: `tf must be one of ${Object.keys(TIMEFRAMES).join(", ")}` }, 400);
    const limit = limitOf(c.req.query("limit"), 200, 1000);
    const since = Math.floor(Date.now() / 1000) - seconds * limit;
    const rows = db.prepare("SELECT ts, price FROM prices WHERE market = ? AND ts >= ? ORDER BY ts").all(market, since) as { ts: number; price: string }[];
    const candles = buildCandles(rows.map((r) => ({ ts: r.ts, price: BigInt(r.price) })), seconds);
    return c.json(toJson({ market, tf, source: "oracle rounds (300s)", candles }));
  });

  app.get("/positions/:address", async (c) => {
    const trader = c.req.param("address");
    const open = db.prepare("SELECT id FROM positions WHERE trader = ? AND status = 'open' ORDER BY opened_at DESC").all(trader) as { id: string }[];
    const live = await Promise.all(open.map((p) => livePosition(BigInt(p.id)).catch(() => null)));
    const closed = db.prepare("SELECT * FROM positions WHERE trader = ? AND status = 'closed' ORDER BY closed_at DESC LIMIT ?").all(trader, limitOf(c.req.query("limit"), 50, 500));
    return c.json(toJson({ trader, open: tag(live.filter((p) => p !== null)), closed: tag(closed) }));
  });

  app.get("/orders/:address", (c) => {
    const rows = db.prepare("SELECT * FROM orders WHERE trader = ? ORDER BY created_at DESC LIMIT ?").all(c.req.param("address"), limitOf(c.req.query("limit"), 50, 500));
    return c.json({ trader: c.req.param("address"), orders: tag(rows) });
  });

  app.get("/trades", (c) => {
    const market = c.req.query("market")?.toUpperCase();
    const limit = limitOf(c.req.query("limit"), 50, 500);
    const rows = market
      ? db.prepare("SELECT * FROM trades WHERE market = ? ORDER BY ts DESC, event_id DESC LIMIT ?").all(market, limit)
      : db.prepare("SELECT * FROM trades ORDER BY ts DESC, event_id DESC LIMIT ?").all(limit);
    return c.json({ trades: tag(rows) });
  });

  app.get("/vault", async (c) => {
    const { info, reconciliation } = await vault();
    const { apr, windowHours } = aprEstimate(db, info.nav, info.total_shares);
    const volume = db.prepare("SELECT COUNT(*) AS n FROM trades WHERE ts >= ?").get(Math.floor(Date.now() / 1000) - 86_400) as { n: number };
    return c.json(
      toJson({
        ...info,
        sharePrice: sharePrice(info.nav, info.total_shares),
        utilizationOfAssets: info.assets > 0n ? Number(info.reserved) / Number(info.assets) : 0,
        aprEstimate: apr,
        aprWindowHours: windowHours,
        trades24h: volume.n,
        reconciliation,
      }),
    );
  });

  return app;
}
