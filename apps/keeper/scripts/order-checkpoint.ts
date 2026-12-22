/**
 * Keeper checkpoint (run while `pnpm dev` is running): the four bot accounts place N market orders
 * across every open market, then request closes for every position that opened. The script checks
 * that every request was handled by the keeper and that each fill used exactly the first oracle
 * round after the request: oracle_ts is the first relayed round > request time, and the fill price
 * equals the testnet oracle price stored for that round.
 * Usage: pnpm --filter @orbitfx/keeper checkpoint:orders [orders=100]
 */
import { ExchangeEvents, MARKETS, ORACLE_RESOLUTION, oracleClient, sleep, view, type IndexedEvent } from "@orbitfx/sdk";
import { actor, BOT_IDENTITIES, quotes } from "../src/lib/actors.js";
import { config, padIds, testnetServer } from "../src/lib/env.js";
import { testnetAsset } from "../src/relayer/feeds.js";

const N = Number(process.argv[2] ?? 100);
const USDC = 10_000_000n;
const TIMEOUT_MS = 20 * 60_000;

const server = testnetServer();
const events = new ExchangeEvents(server, config.testnet, config.contracts.exchange);
const oracle = oracleClient(config.testnet, config.contracts.testOracle);
const bots = BOT_IDENTITIES.map((id) => actor(id));
const startLedger = (await server.getLatestLedger()).sequence;

const prices = await quotes(MARKETS.map((m) => m.id));
const open = MARKETS.filter((m) => prices.has(m.id));
if (open.length === 0) throw new Error("no market is open (weekend?) or prices are stale: is the relayer running?");
console.log(`placing ${N} orders on ${open.map((m) => m.id).join(", ")} from ${bots.length} bots (fees sponsored by the keeper)`);

// ---- 1. place orders, round-robin across bots (each bot's sender queues its own sequence)
const placed = await Promise.all(
  Array.from({ length: N }, async (_, i) => {
    const bot = bots[i % bots.length]!;
    const m = open[i % open.length]!;
    const price = prices.get(m.id)!;
    const isLong = i % 3 !== 0;
    const collateral = BigInt(20 + (i % 5) * 10) * USDC;
    const leverage = BigInt(Math.min(m.maxLeverage - 1, 2 + (i % 4))); // below max: leverage counts collateral after the open fee
    const acceptable = isLong ? (price * 105n) / 100n : (price * 95n) / 100n;
    const res = await bot.sender.send("request_open", () =>
      bot.exchange.request_open({ trader: bot.address, market: m.id, is_long: isLong, collateral, size: collateral * leverage, acceptable_price: acceptable, tp: 0n, sl: 0n }),
      padIds,
    );
    return { orderId: res.value, bot };
  }),
);
console.log(`placed ${placed.length} orders (ids ${placed[0]?.orderId}…${placed.at(-1)?.orderId})`);

// ---- 2. wait until the keeper has handled every order
const seen: IndexedEvent[] = [];
let cursor = await events.drain({ startLedger }, (p) => void seen.push(...p.events));
const done = (orderIds: bigint[]) => {
  const handled = new Set(seen.flatMap((e) => (e.event.name === "PositionOpened" || e.event.name === "OrderCancelled" ? [e.event.data.order_id] : [])));
  return orderIds.every((id) => handled.has(id));
};
async function waitFor(pred: () => boolean, what: string) {
  const deadline = Date.now() + TIMEOUT_MS;
  let polls = 0;
  while (!pred()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    if (polls++ % 12 === 0) console.log(`waiting for ${what}… (${seen.length} events seen)`);
    await sleep(5000);
    cursor = await events.drain({ cursor }, (p) => void seen.push(...p.events));
  }
}
await waitFor(() => done(placed.map((p) => p.orderId)), "order fills");

// ---- 3. verify every fill against the oracle round
const created = new Map(seen.flatMap((e) => (e.event.name === "OrderCreated" ? [[e.event.data.order_id!, e.event.data] as const] : [])));
const mine = new Set(placed.map((p) => p.orderId));
const opened = seen.flatMap((e) => (e.event.name === "PositionOpened" && mine.has(e.event.data.order_id!) ? [e.event.data] : []));
const refunded = seen.flatMap((e) => (e.event.name === "OrderCancelled" && mine.has(e.event.data.order_id!) ? [e.event.data] : []));
let badFills = 0;

async function checkRound(market: string, requestedAt: bigint, oracleTs: bigint, price: bigint, label: string) {
  const expected = (requestedAt / BigInt(ORACLE_RESOLUTION) + 1n) * BigInt(ORACLE_RESOLUTION);
  const stored = await view("price", () => oracle.price({ asset: testnetAsset(market), timestamp: oracleTs }));
  // The aligned round is the first one after the request; if it was never written, the fill uses
  // the next round that was (the adapter's fallback), which must still be the first one after it.
  const firstAfter = oracleTs === expected || !(await view("price", () => oracle.price({ asset: testnetAsset(market), timestamp: expected })));
  const ok = oracleTs > requestedAt && firstAfter && stored?.price === price;
  if (!ok) {
    badFills++;
    console.log(`BAD ${label} market=${market} requested=${requestedAt} oracle_ts=${oracleTs} expected=${expected} price=${price} stored=${stored?.price}`);
  }
}

for (const o of opened) {
  const c = created.get(o.order_id!)!;
  await checkRound(o.market, c.created_at!, o.oracle_ts!, o.entry_price!, `open order=${o.order_id}`);
}
console.log(`opens: ${opened.length} filled, ${refunded.length} refunded (reasons ${JSON.stringify(countBy(refunded.map((r) => r.reason)))}), bad fills ${badFills}`);

// ---- 4. close every opened position, then verify the exits the same way
const owners = new Map(placed.map((p) => [p.orderId, p.bot]));
await Promise.all(
  opened.map(async (o) => {
    const bot = owners.get(o.order_id!)!;
    await bot.sender.send("request_close", () => bot.exchange.request_close({ position_id: o.position_id!, acceptable_price: 0n }));
  }),
);
console.log(`requested ${opened.length} closes`);
const positionIds = opened.map((o) => o.position_id!);
await waitFor(() => {
  const closed = new Set(seen.flatMap((e) => (e.event.name === "PositionClosed" ? [e.event.data.position_id] : [])));
  return positionIds.every((id) => closed.has(id));
}, "close fills");

const closeReq = new Map(seen.flatMap((e) => (e.event.name === "CloseRequested" ? [[e.event.data.position_id!, e.event.data.requested_at!] as const] : [])));
const closes = seen.flatMap((e) => (e.event.name === "PositionClosed" && positionIds.includes(e.event.data.position_id!) ? [e.event.data] : []));
const before = badFills;
for (const c of closes) {
  if (c.kind === 0) await checkRound(c.market, closeReq.get(c.position_id!)!, c.oracle_ts!, c.exit_price!, `close position=${c.position_id}`);
}
const pnl = closes.reduce((s, c) => s + (c.pnl ?? 0n), 0n);
console.log(`closes: ${closes.length} (kinds ${JSON.stringify(countBy(closes.map((c) => c.kind)))}), bad fills ${badFills - before}, net trader PnL ${Number(pnl) / Number(USDC)} USDC`);
console.log(JSON.stringify({ orders: N, filled: opened.length, refunded: refunded.length, closed: closes.length, badFills }));
process.exit(badFills === 0 ? 0 : 1);

function countBy<T>(xs: T[]): Record<string, number> {
  return xs.reduce<Record<string, number>>((acc, x) => ((acc[String(x)] = (acc[String(x)] ?? 0) + 1), acc), {});
}

