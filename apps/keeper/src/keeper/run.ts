/**
 * Keeper: fills orders and close requests at the first oracle round after the request, liquidates
 * under-margined positions and fires TP/SL triggers. Every action is permissionless on-chain; the
 * contract re-checks everything, so a wrong local decision only costs a failed simulation.
 */
import { ContractCallError, ErrorCode, ExchangeEvents, adapterClient, exchangeClient, oracleClient, view, type Exchange, type MarketParams } from "@orbitfx/sdk";
import type { contract } from "@stellar/stellar-sdk";
import { config, padIds, testnetServer } from "../lib/env.js";
import type { Logger } from "../lib/log.js";
import { testnetAsset } from "../relayer/feeds.js";
import { Book } from "./book.js";
import { fillable, positionAction, type Action, type MarketView } from "./decide.js";
import { keeperLanes, onLeastBusy } from "./pool.js";

const TICK_MS = Number(process.env.KEEPER_TICK_MS ?? 5000);
const STATE_REFRESH_MS = 30_000;
const EMPTY_SIDE = { size: 0n, units: 0n, collateral: 0n, max_profit: 0n };
const EMPTY_STATE: MarketView["state"] = { long: EMPTY_SIDE, short: EMPTY_SIDE, borrow_index: 0n, funding_index: 0n, last_accrual: 0n };
/** Exchange `order_expiry` default: after this an unfillable order can be cancelled by its trader. */
const ORDER_EXPIRY_SECONDS = 900;
/** Orders still pending after this long are reported as stuck. */
const STUCK_AFTER_SECONDS = 600;

export interface KeeperStats {
  filled: number;
  refunded: number;
  closed: number;
  liquidated: number;
  triggered: number;
  closeDropped: number;
  expired: number;
  failed: number;
  execFeesEarned: bigint;
}

export interface Keeper {
  stats: KeeperStats;
  book: Book;
  stop(): void;
}

export async function startKeeper(log: Logger): Promise<Keeper> {
  const server = testnetServer();
  const { executor, lanes } = keeperLanes();
  const reader = exchangeClient(config.testnet, config.contracts.exchange);
  const adapter = adapterClient(config.testnet, config.contracts.adapter);
  const oracle = oracleClient(config.testnet, config.contracts.testOracle);
  const events = new ExchangeEvents(server, config.testnet, config.contracts.exchange);
  const book = new Book();
  const params = new Map<string, MarketParams>();
  const inFlight = new Set<string>();
  const stats: KeeperStats = { filled: 0, refunded: 0, closed: 0, liquidated: 0, triggered: 0, closeDropped: 0, expired: 0, failed: 0, execFeesEarned: 0n };
  const execFee = (await view("config", () => reader.config())).exec_fee;
  const markets = await view("markets", () => reader.markets());

  let cursor = await events.drain({ startLedger: Number(process.env.KEEPER_START_LEDGER ?? 0) }, (p) => p.events.forEach((e) => book.apply(e.event)));
  log.info("keeper started", { executor, lanes: lanes.map((l) => l.sender.publicKey), pendingOrders: book.orders.size, openPositions: book.positions.size });

  /**
   * Oracle data for a market. The latest round is read every tick (cheap); the adapter quote and
   * accrued market state, needed only for positions, are re-read when a new round arrives or every
   * STATE_REFRESH_MS (fees accrue continuously), to stay within public RPC rate limits.
   */
  const positionData = new Map<string, { round: number | undefined; at: number; state: MarketView["state"]; quote: MarketView["quote"] }>();
  async function marketView(market: string, withPositions: boolean): Promise<MarketView> {
    let p = params.get(market);
    if (!p) {
      p = await view("market", () => reader.market({ market }));
      params.set(market, p);
    }
    const last = await view("lastprice", () => oracle.lastprice({ asset: testnetAsset(market) }));
    const lastRound = last ? Number(last.timestamp) : undefined;
    const cached = positionData.get(market);
    if (withPositions && (!cached || cached.round !== lastRound || Date.now() - cached.at > STATE_REFRESH_MS)) {
      const [state, quote] = await Promise.all([
        view("market_state", () => reader.market_state({ market })),
        view("quote", () => adapter.quote({ market })).catch(() => undefined), // stale or closed
      ]);
      positionData.set(market, { round: lastRound, at: Date.now(), state, quote: quote ? { price: quote.price, timestamp: Number(quote.timestamp) } : undefined });
    }
    const data = positionData.get(market);
    return { params: p, lastRound, state: data?.state ?? EMPTY_STATE, quote: withPositions ? data?.quote : undefined };
  }

  async function act(action: Action): Promise<void> {
    const key = `${action.kind}:${action.id}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);
    try {
      await onLeastBusy(lanes, async ({ sender, exchange }) => {
        const res = await sender.send(action.kind, () => build(exchange, action, executor), action.kind === "execute_open" ? padIds : {});
        record(action, res.value, res.hash);
      });
    } catch (e) {
      handleFailure(action, e);
    } finally {
      inFlight.delete(key);
    }
  }


  function record(action: Action, value: unknown, tx: string) {
    switch (action.kind) {
      case "execute_open": {
        const r = value as Exchange.OpenResult;
        if (r.tag === "Opened") stats.filled++;
        else stats.refunded++;
        stats.execFeesEarned += execFee;
        book.forgetOrder(action.id);
        log.info(r.tag === "Opened" ? "order filled" : "order refunded", { order: action.id, result: r.tag, value: r.values[0], tx });
        break;
      }
      case "execute_close": {
        const r = value as Exchange.CloseResult;
        if (r.tag === "Closed") stats.closed++;
        else stats.closeDropped++;
        stats.execFeesEarned += execFee;
        if (r.tag === "Closed") book.forgetPosition(action.id);
        else book.dirty.add(action.id);
        log.info(r.tag === "Closed" ? "position closed" : "close request dropped", { position: action.id, value: r.values[0], tx });
        break;
      }
      case "liquidate":
        stats.liquidated++;
        book.forgetPosition(action.id);
        log.info("position liquidated", { position: action.id, reward: value, tx });
        break;
      case "execute_trigger":
        stats.triggered++;
        stats.execFeesEarned += execFee;
        book.forgetPosition(action.id);
        log.info("TP/SL executed", { position: action.id, payout: value, tx });
        break;
    }
  }

  function handleFailure(action: Action, e: unknown) {
    if (e instanceof ContractCallError) {
      if (e.code === ErrorCode.OrderNotFound) return book.forgetOrder(action.id);
      if (e.code === ErrorCode.PositionNotFound) return book.forgetPosition(action.id);
      // The round is not there yet, or the position recovered: try again next tick.
      if (e.code === ErrorCode.NotYet || e.code === ErrorCode.NotLiquidatable || e.code === ErrorCode.NotTriggered) return;
      if (e.code === ErrorCode.Stale && action.kind === "execute_open") {
        // The order's round is older than the oracle's max age, so it can never fill; the contract
        // lets the trader cancel and get the escrow back once the order has expired.
        const order = book.orders.get(action.id);
        if (!order || Date.now() / 1000 - order.createdAt < ORDER_EXPIRY_SECONDS) return;
        book.forgetOrder(action.id);
        stats.expired++;
        return log.warn("order expired unfilled (its round is past the oracle max age); trader can cancel_order for a refund", { order: action.id });
      }
    }
    stats.failed++;
    log.warn("action failed", { action: action.kind, id: action.id, err: e });
  }

  async function tick() {
    const page = await events.page({ cursor });
    page.events.forEach((e) => book.apply(e.event));
    cursor = page.cursor;

    for (const id of [...book.dirty]) {
      try {
        book.positions.set(id, await view("position", () => reader.position({ position_id: id })));
        book.dirty.delete(id);
      } catch (e) {
        if (e instanceof ContractCallError && e.code === ErrorCode.PositionNotFound) book.forgetPosition(id);
        else throw e;
      }
    }

    const withPositions = new Set([...book.positions.values()].flatMap((p) => (p ? [p.market] : [])));
    const active = new Set([...[...book.orders.values()].map((o) => o.market), ...withPositions]);
    const views = new Map(await Promise.all([...active].filter((m) => markets.includes(m)).map(async (m) => [m, await marketView(m, withPositions.has(m))] as const)));

    const now = Math.floor(Date.now() / 1000);
    const work: Promise<void>[] = [];
    for (const o of book.orders.values()) {
      if (fillable(o.createdAt, views.get(o.market)?.lastRound)) work.push(act({ kind: "execute_open", id: o.id }));
      else if (now - o.createdAt > STUCK_AFTER_SECONDS) log.warn("order waiting for a round", { order: o.id, market: o.market, ageSeconds: now - o.createdAt });
    }
    for (const p of book.positions.values()) {
      const v = p && views.get(p.market);
      const action = p && v ? positionAction(p, v) : null;
      if (action) work.push(act(action));
    }
    await Promise.all(work);
  }

  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastSummary = 0;
  const loop = async () => {
    try {
      await tick();
    } catch (e) {
      log.error("tick failed, will retry", { err: e });
    }
    if (Date.now() - lastSummary > 60_000) {
      lastSummary = Date.now();
      log.info("summary", { ...stats, pendingOrders: book.orders.size, openPositions: book.positions.size });
    }
    if (!stopped) timer = setTimeout(loop, TICK_MS);
  };
  void loop();

  return {
    stats,
    book,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

function build(exchange: Exchange.Client, a: Action, executor: string): Promise<contract.AssembledTransaction<unknown>> {
  switch (a.kind) {
    case "execute_open":
      return exchange.execute_open({ executor, order_id: a.id });
    case "execute_close":
      return exchange.execute_close({ executor, position_id: a.id });
    case "liquidate":
      return exchange.liquidate({ liquidator: executor, position_id: a.id });
    case "execute_trigger":
      return exchange.execute_trigger({ executor, position_id: a.id });
  }
}
