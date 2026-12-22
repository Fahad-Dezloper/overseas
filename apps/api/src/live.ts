/** Live contract reads for the API, cached briefly so request bursts do not hammer the RPC. */
import {
  adapterClient,
  borrowAprBps,
  ContractCallError,
  errorName,
  exchangeClient,
  fundingAprBps,
  liquidationPrice,
  MARKETS,
  readReconciliation,
  TESTNET,
  utilizationBps,
  view,
  type Exchange,
} from "@orbitfx/sdk";
import { config } from "./config.js";
import type { Db } from "./db.js";

const exchange = exchangeClient(config.net, config.contracts.exchange);
const adapter = adapterClient(config.net, config.contracts.adapter);

function cached<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let at = 0;
  let value: Promise<T> | undefined;
  return () => {
    if (!value || Date.now() - at > ttlMs) {
      at = Date.now();
      value = load().catch((e) => {
        value = undefined;
        throw e;
      });
    }
    return value;
  };
}

const marketConfig = new Map<string, () => Promise<Exchange.MarketConfig>>();
function configOf(market: string) {
  let f = marketConfig.get(market);
  if (!f) marketConfig.set(market, (f = cached(60_000, () => view("market", () => exchange.market({ market })))));
  return f();
}

async function quoteStatus(market: string): Promise<{ status: "live" | "closed" | "stale" | "unavailable"; price?: bigint; ts?: number }> {
  try {
    const q = await view("quote", () => adapter.quote({ market }));
    return { status: "live", price: q.price, ts: Number(q.timestamp) };
  } catch (e) {
    if (e instanceof ContractCallError) return { status: errorName(e.code) === "MarketClosed" ? "closed" : errorName(e.code) === "Stale" ? "stale" : "unavailable" };
    throw e;
  }
}

export const markets = cached(5_000, async () =>
  Promise.all(
    MARKETS.map(async (m) => {
      const [cfg, state, quote] = await Promise.all([configOf(m.id), view("market_state", () => exchange.market_state({ market: m.id })), quoteStatus(m.id)]);
      return {
        id: m.id,
        display: m.display,
        fxHours: m.fxHours,
        stellarToken: m.stellarToken ?? null,
        config: cfg,
        quote,
        openInterest: { long: state.long.size, short: state.short.size },
        utilizationBps: utilizationBps(state, cfg),
        borrowAprBps: borrowAprBps(state, cfg),
        fundingAprBps: fundingAprBps(state, cfg),
        lastFillPrice: state.last_price,
      };
    }),
  ),
);

export const vault = cached(5_000, async () => {
  const [info, rec] = await Promise.all([view("vault", () => exchange.vault()), readReconciliation(config.net, config.contracts.exchange, TESTNET.contracts.usdc)]);
  return { info, reconciliation: rec };
});

/** Share price in USDC per share-unit of 1 USDC at the first deposit (shares carry 6 extra decimals). */
export function sharePrice(nav: bigint, totalShares: bigint): number {
  return totalShares === 0n ? 1 : (Number(nav) * 1e6) / Number(totalShares);
}

/** Annualised share-price growth over the stored snapshots (null until an hour of history exists). */
export function aprEstimate(db: Db, nowNav: bigint, nowShares: bigint): { apr: number | null; windowHours: number } {
  const since = Math.floor(Date.now() / 1000) - 7 * 86_400;
  const old = db.prepare("SELECT ts, nav, total_shares FROM vault_snapshots WHERE ts >= ? ORDER BY ts LIMIT 1").get(since) as
    | { ts: number; nav: string; total_shares: string }
    | undefined;
  if (!old) return { apr: null, windowHours: 0 };
  const hours = (Date.now() / 1000 - old.ts) / 3600;
  if (hours < 1) return { apr: null, windowHours: hours };
  const growth = sharePrice(nowNav, nowShares) / sharePrice(BigInt(old.nav), BigInt(old.total_shares)) - 1;
  return { apr: growth * ((365 * 24) / hours), windowHours: hours };
}

/** Open position with its live health and liquidation price. */
export async function livePosition(id: bigint) {
  const p = await view("position", () => exchange.position({ position_id: id }));
  const [h, cfg, state] = await Promise.all([
    view("health", () => exchange.health({ position_id: id })).catch(() => null), // stale price or closed market
    configOf(p.market),
    view("market_state", () => exchange.market_state({ market: p.market })),
  ]);
  return { position: p, health: h, liquidationPrice: liquidationPrice(p, state, cfg) };
}
