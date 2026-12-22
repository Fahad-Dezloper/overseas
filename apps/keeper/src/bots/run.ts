/**
 * Testnet bot traders and a bot liquidity provider. These are scripted programs, clearly labelled
 * in every log line (`svc: bots.*`), trading test USDC against live relayed oracle prices. They
 * exist so the testnet deployment has realistic activity; they are not users.
 */
import { ExchangeEvents, MARKETS, ORACLE_RESOLUTION, sleep, USDC_SCALE, type Exchange } from "@orbitfx/sdk";
import { actor, quotes, type Actor } from "../lib/actors.js";
import { config, padIds, testnetServer } from "../lib/env.js";
import type { Logger } from "../lib/log.js";
import { between, closeAcceptable, planOpen, PROFILES, px, usdc, type BotProfile } from "./strategy.js";

const TICK_MS = Number(process.env.BOTS_TICK_MS ?? 45_000);
/** Chance per tick that a bot with room opens a new trade. */
const OPEN_CHANCE = Number(process.env.BOTS_OPEN_CHANCE ?? 0.5);
const LP_IDENTITY = process.env.LP_IDENTITY ?? "orbitfx-lp";
const LP_TICK_MS = 10 * 60_000;
/** Exchange `order_expiry` default. */
const ORDER_EXPIRY_SECONDS = 900;

interface OwnPosition {
  market: string;
  isLong: boolean;
  openedRound: number;
  holdRounds: number;
  closeRequested: boolean;
}

interface BotState {
  profile: BotProfile;
  actor: Actor;
  /** Pending order id → created_at (seconds). */
  pending: Map<bigint, number>;
  positions: Map<bigint, OwnPosition>;
  opened: number;
  closed: number;
  pnl: bigint;
}

export interface Bots {
  stop(): void;
}

export async function startBots(log: Logger): Promise<Bots> {
  const server = testnetServer();
  const events = new ExchangeEvents(server, config.testnet, config.contracts.exchange);
  const bots: BotState[] = PROFILES.map((profile) => ({ profile, actor: actor(profile.identity), pending: new Map(), positions: new Map(), opened: 0, closed: 0, pnl: 0n }));
  const byAddress = new Map(bots.map((b) => [b.actor.address, b]));
  const history = new Map<string, bigint[]>();
  const rng = Math.random;
  let stopped = false;

  // Pick up positions left open by an earlier run, so they still get closed.
  let cursor = await recoverOpen(events, bots, log);

  const onEvent = (e: Exchange.ContractEvent) => {
    const trader = "trader" in e.data ? byAddress.get(String(e.data.trader)) : undefined;
    if (!trader) return;
    const blog = log.child(trader.profile.label.split(" ")[0]!);
    switch (e.name) {
      case "PositionOpened": {
        trader.pending.delete(e.data.order_id!);
        trader.positions.set(e.data.position_id!, {
          market: e.data.market,
          isLong: e.data.is_long!,
          openedRound: Number(e.data.oracle_ts),
          holdRounds: between(rng, trader.profile.holdRounds),
          closeRequested: false,
        });
        trader.opened++;
        blog.info("bot position opened", { position: e.data.position_id, market: e.data.market, long: e.data.is_long, sizeUsdc: usdc(e.data.size!), entry: px(e.data.entry_price!) });
        break;
      }
      case "OrderCancelled":
        if (trader.pending.delete(e.data.order_id!)) blog.warn("bot order refunded", { order: e.data.order_id, reason: e.data.reason });
        break;
      case "PositionClosed":
        if (trader.positions.delete(e.data.position_id!)) {
          trader.closed++;
          trader.pnl += e.data.pnl!;
          blog.info("bot position closed", { position: e.data.position_id, kind: e.data.kind, pnlUsdc: usdc(e.data.pnl!), exit: px(e.data.exit_price!) });
        }
        break;
      default:
        break;
    }
  };

  async function pollEvents() {
    while (!stopped) {
      try {
        cursor = await events.drain({ cursor }, (p) => p.events.forEach((ie) => onEvent(ie.event)));
      } catch (e) {
        log.warn("bot event poll failed, will retry", { err: e });
      }
      await sleep(5_000);
    }
  }

  async function tickBot(bot: BotState, prices: Map<string, bigint>, now: number) {
    const blog = log.child(bot.profile.label.split(" ")[0]!);
    // An order that missed its round (keeper down too long) is refunded by cancelling it after expiry.
    for (const [id, createdAt] of bot.pending) {
      if (now - createdAt < ORDER_EXPIRY_SECONDS + 60) continue;
      try {
        const res = await bot.actor.sender.send("cancel_order", () => bot.actor.exchange.cancel_order({ order_id: id }));
        blog.info("bot cancelled expired order", { order: id, tx: res.hash });
      } catch (e) {
        blog.warn("bot cancel failed", { order: id, err: e });
      }
      bot.pending.delete(id);
    }
    for (const [id, p] of bot.positions) {
      const price = prices.get(p.market);
      if (p.closeRequested || !price || now - p.openedRound < p.holdRounds * ORACLE_RESOLUTION) continue;
      try {
        const res = await bot.actor.sender.send("request_close", () => bot.actor.exchange.request_close({ position_id: id, acceptable_price: closeAcceptable(p.isLong, price) }));
        p.closeRequested = true;
        blog.info("bot close requested", { position: id, tx: res.hash });
      } catch (e) {
        blog.warn("bot close request failed", { position: id, err: e });
      }
    }
    const open = MARKETS.filter((m) => prices.has(m.id));
    if (open.length === 0 || bot.pending.size + bot.positions.size >= bot.profile.maxOpen || rng() > OPEN_CHANCE) return;
    const m = open[Math.floor(rng() * open.length)]!;
    const plan = planOpen(bot.profile, m.maxLeverage, prices.get(m.id)!, history.get(m.id) ?? [], rng);
    try {
      const res = await bot.actor.sender.send(
        "request_open",
        () => bot.actor.exchange.request_open({ trader: bot.actor.address, market: m.id, is_long: plan.isLong, collateral: plan.collateral, size: plan.size, acceptable_price: plan.acceptablePrice, tp: plan.tp, sl: plan.sl }),
        padIds,
      );
      bot.pending.set(res.value, Math.floor(Date.now() / 1000));
      blog.info("bot order placed", { order: res.value, market: m.id, long: plan.isLong, collateralUsdc: usdc(plan.collateral), leverage: Number(plan.size / plan.collateral), tp: plan.tp ? px(plan.tp) : null, sl: plan.sl ? px(plan.sl) : null, tx: res.hash });
    } catch (e) {
      blog.warn("bot order failed", { market: m.id, err: e });
    }
  }

  async function tradeLoop() {
    while (!stopped) {
      const prices = await quotes(MARKETS.map((m) => m.id));
      for (const [market, price] of prices) {
        const h = history.get(market) ?? [];
        if (h.at(-1) !== price) history.set(market, [...h, price].slice(-12));
      }
      const now = Math.floor(Date.now() / 1000);
      await Promise.all(bots.map((b) => tickBot(b, prices, now)));
      await sleep(TICK_MS * (0.75 + rng() * 0.5));
    }
  }

  const lp = actor(LP_IDENTITY);
  async function lpLoop() {
    const llog = log.child("lp");
    while (!stopped) {
      // Deposits between 1,000 and 5,000 test USDC; now and then queues a small withdrawal.
      try {
        if (rng() < 0.8) {
          const amount = BigInt(between(rng, [1_000, 5_000])) * USDC_SCALE;
          const res = await lp.sender.send("deposit", () => lp.exchange.deposit({ from: lp.address, amount }));
          llog.info("bot LP deposited", { usdc: usdc(amount), shares: res.value, tx: res.hash });
        } else {
          const shares = (await lp.exchange.shares({ owner: lp.address })).result / 200n;
          const res = await lp.sender.send("request_withdraw", () => lp.exchange.request_withdraw({ owner: lp.address, shares }));
          llog.info("bot LP queued withdrawal", { shares, unlockAt: res.value, tx: res.hash });
        }
      } catch (e) {
        llog.warn("bot LP action failed", { err: e });
      }
      await sleep(LP_TICK_MS * (0.75 + rng() * 0.5));
    }
  }

  async function summaryLoop() {
    while (!stopped) {
      await sleep(60_000);
      log.info("bots summary", {
        bots: bots.map((b) => ({ bot: b.profile.label, pending: b.pending.size, open: b.positions.size, opened: b.opened, closed: b.closed, realisedPnlUsdc: usdc(b.pnl) })),
      });
    }
  }

  log.info("bots started (testnet, scripted, test USDC only)", { bots: bots.map((b) => ({ bot: b.profile.label, address: b.actor.address })), lp: lp.address });
  void pollEvents();
  void tradeLoop();
  void lpLoop();
  void summaryLoop();
  return { stop: () => void (stopped = true) };
}

/** Rebuild the bots' open positions and pending orders from the last day of events; returns the cursor to continue from. */
async function recoverOpen(events: ExchangeEvents, bots: BotState[], log: Logger): Promise<string> {
  const byAddress = new Map(bots.map((b) => [b.actor.address, b]));
  const latest = (await testnetServer().getLatestLedger()).sequence;
  // One day of history is enough: bots hold for at most an hour.
  const cursor = await events.drain({ startLedger: Math.max(1, latest - 17_280) }, (p) => {
    for (const { event: e } of p.events) {
      const bot = "trader" in e.data ? byAddress.get(String(e.data.trader)) : undefined;
      if (!bot) continue;
      if (e.name === "OrderCreated") bot.pending.set(e.data.order_id!, Number(e.data.created_at));
      if (e.name === "OrderCancelled") bot.pending.delete(e.data.order_id!);
      if (e.name === "PositionOpened") bot.pending.delete(e.data.order_id!);
      if (e.name === "PositionOpened") bot.positions.set(e.data.position_id!, { market: e.data.market, isLong: e.data.is_long!, openedRound: Number(e.data.oracle_ts), holdRounds: 1, closeRequested: false });
      if (e.name === "CloseRequested") {
        const p = bot.positions.get(e.data.position_id!);
        if (p) p.closeRequested = true;
      }
      if (e.name === "PositionClosed") bot.positions.delete(e.data.position_id!);
    }
  });
  const open = bots.reduce((n, b) => n + b.positions.size, 0);
  const pending = bots.reduce((n, b) => n + b.pending.size, 0);
  if (open || pending) log.info("bots recovered positions and orders from earlier runs", { open, pending });
  return cursor;
}
