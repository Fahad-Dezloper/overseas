/**
 * Soroban venue: the OrbitFX exchange contract on Stellar testnet. Orders fill at the first
 * Reflector round after they are placed; a USDC vault is the counterparty. Market data and history
 * come from apps/api (or its mock), writes go through the connected wallet.
 */
import { bps, liquidationPrice, type MarketParams, type MarketStateLike } from "@orbitfx/sdk";
import { AccountSetup } from "@/components/wallet/AccountSetup";
import { api, type ApiMarket } from "../api";
import { BOT_ACCOUNTS, explorer, ROUND_SECONDS } from "../config";
import { contractTx, loadAccountInfo, readConfig } from "../chain/tx";
import { rawToUsd, toUsdcRaw, usdc } from "../format";
import { nextRound } from "../hours";
import { startSorobanFeed } from "./soroban-feed";
import type { Candle, CloseKind, ExecutionModel, OpenPreview, Venue, VenueAccount, VenueMarket, VenuePosition } from "./types";

const PRICE_SCALE = 1e14;
const rawPrice = (usd: number): bigint => (Number.isFinite(usd) && usd > 0 ? BigInt(Math.round(usd * PRICE_SCALE)) : 0n);

/** Exchange parameters read once from the contract (exec fee, order expiry). */
let chainCfg: { execFee: number; orderExpiry: number } | null = null;
let cfgPromise: Promise<void> | null = null;
function ensureConfig(): Promise<void> {
  if (!cfgPromise)
    cfgPromise = readConfig()
      .then((c) => {
        chainCfg = { execFee: usdc(c.exec_fee), orderExpiry: Number(c.order_expiry) };
      })
      .catch(() => {
        cfgPromise = null;
      });
  return cfgPromise;
}

/** Contract parameters per market, kept for exact previews. */
const params = new Map<string, MarketParams>();

function toParams(m: ApiMarket): MarketParams {
  const c = m.config;
  return {
    max_leverage: c.max_leverage,
    min_collateral: BigInt(c.min_collateral),
    open_fee_bps: c.open_fee_bps,
    close_fee_bps: c.close_fee_bps,
    maintenance_margin_bps: c.maintenance_margin_bps,
    liquidation_fee_bps: c.liquidation_fee_bps,
    max_oi_long: BigInt(c.max_oi_long),
    max_oi_short: BigInt(c.max_oi_short),
    borrow_rate: BigInt(c.borrow_rate),
    funding_factor: BigInt(c.funding_factor),
    max_profit_bps: c.max_profit_bps,
  };
}

function toMarket(m: ApiMarket): VenueMarket {
  params.set(m.id, toParams(m));
  return {
    id: m.id,
    price: m.quote.price ? rawToUsd(m.quote.price) : m.lastFillPrice !== "0" ? rawToUsd(m.lastFillPrice) : null,
    priceTs: m.quote.ts ?? null,
    status: !m.config.enabled ? "disabled" : m.quote.status === "live" ? "open" : m.quote.status,
    maxLeverage: m.config.max_leverage,
    minCollateral: usdc(m.config.min_collateral),
    openFeeBps: m.config.open_fee_bps,
    closeFeeBps: m.config.close_fee_bps,
    maintenanceMarginBps: m.config.maintenance_margin_bps,
    oiLong: usdc(m.openInterest.long),
    oiShort: usdc(m.openInterest.short),
    oiCapLong: usdc(m.config.max_oi_long),
    oiCapShort: usdc(m.config.max_oi_short),
    fundingAprBps: m.fundingAprBps,
    borrowAprBps: m.borrowAprBps,
    maxProfitBps: m.config.max_profit_bps,
  };
}

const ZERO_SIDE = { size: 0n, units: 0n, collateral: 0n, max_profit: 0n };
const ZERO_STATE: MarketStateLike = { long: ZERO_SIDE, short: ZERO_SIDE, borrow_index: 0n, funding_index: 0n, last_accrual: 0n };

/** Largest size the contract accepts: size ≤ (collateral − open fee) × max leverage. */
function maxSizeFor(collateral: bigint, m: MarketParams): bigint {
  const lev = BigInt(m.max_leverage);
  const s = (collateral * lev * 10_000n) / (10_000n + BigInt(m.open_fee_bps) * lev) - 1n;
  return s > 0n ? s : 0n;
}

function sizeRaw(collateral: bigint, leverage: number, m: MarketParams): bigint {
  const s = (collateral * BigInt(Math.round(leverage * 100))) / 100n;
  const cap = maxSizeFor(collateral, m);
  return s > cap ? cap : s;
}

const REASONS: Record<number, string> = { 1: "Price moved past your acceptable price", 2: "Market closed", 3: "Exchange paused", 4: "Limits (OI cap or vault capacity)", 5: "Cancelled" };
const CLOSE_KINDS: CloseKind[] = ["close", "take_profit", "stop_loss", "liquidation"];

export const sorobanVenue: Venue = {
  id: "soroban",
  name: "OrbitFX exchange (Soroban)",
  network: "Stellar testnet",

  startFeed: startSorobanFeed,

  execution(): ExecutionModel {
    return {
      mode: "next-oracle-round",
      short: "Fills at next oracle round",
      explain:
        "Your order fills at the first Reflector round after you place it (rounds every 5 minutes). Nobody, including you, can know that price in advance, so there is no front-running. If the price moves past your acceptable price the order is refunded.",
      nextFillAt: (now) => nextRound(now, ROUND_SECONDS),
      orderFee: chainCfg?.execFee,
      triggerFee: chainCfg?.execFee,
    };
  },

  async markets() {
    void ensureConfig();
    return (await api.markets()).map(toMarket);
  },

  async candles(market, tf, limit) {
    const res = await api.candles(market, tf, limit);
    return res.candles.map<Candle>((c) => ({ t: c.t, o: rawToUsd(c.o), h: rawToUsd(c.h), l: rawToUsd(c.l), c: rawToUsd(c.c) }));
  },

  async rounds(market, limit) {
    const res = await api.prices(market, limit);
    return res.rounds.map((r) => ({ ts: r.ts, price: rawToUsd(r.price) }));
  },

  async fills(market, limit = 40) {
    const { trades } = await api.trades(market, limit);
    return trades.map((t) => ({
      id: t.event_id,
      ts: t.ts,
      market: t.market,
      isLong: t.is_long === 1,
      kind: t.kind,
      size: usdc(t.size),
      price: rawToUsd(t.price),
      pnl: t.pnl === null ? undefined : usdc(t.pnl),
      trader: t.trader,
      isBot: BOT_ACCOUNTS.has(t.trader),
      txUrl: /^0+$/.test(t.tx) ? undefined : explorer.tx(t.tx),
    }));
  },

  async account(address): Promise<VenueAccount> {
    await ensureConfig();
    const [pos, ord] = await Promise.all([api.positions(address), api.orders(address)]);
    const expiry = chainCfg?.orderExpiry ?? 0;
    const positions: VenuePosition[] = pos.open.map(({ position: p, health: h, liquidationPrice: liq }) => {
      return {
        id: String(p.id),
        market: p.market,
        isLong: p.is_long,
        size: usdc(p.size),
        collateral: usdc(p.collateral),
        entryPrice: rawToUsd(p.entry_price),
        markPrice: h ? rawToUsd(h.price) : null,
        liqPrice: liq && liq !== "0" ? rawToUsd(liq) : null,
        pnl: h ? usdc(h.equity) - usdc(p.collateral) : null,
        accruedFees: h ? usdc(h.borrow_fee) + usdc(h.funding_fee) : 0,
        tp: p.tp !== "0" ? rawToUsd(p.tp) : null,
        sl: p.sl !== "0" ? rawToUsd(p.sl) : null,
        openedAt: Number(p.opened_at),
        closePendingSince: p.close_at !== "0" ? Number(p.close_at) : undefined,
      };
    });
    const orders = ord.orders.map((o) => ({
      id: o.id,
      market: o.market,
      isLong: o.is_long === 1,
      size: usdc(o.size),
      collateral: usdc(o.collateral),
      acceptablePrice: rawToUsd(o.acceptable_price),
      createdAt: o.created_at,
      status: o.status === "refunded" && o.reason === 5 ? ("cancelled" as const) : o.status,
      reason: o.reason ? REASONS[o.reason] : undefined,
      txUrl: explorer.tx(o.tx),
      fillsAt: nextRound(o.created_at, ROUND_SECONDS),
      cancellableAt: expiry ? o.created_at + expiry : undefined,
    }));
    const history = pos.closed.map((c) => ({
      id: c.id,
      market: c.market,
      isLong: c.is_long === 1,
      size: usdc(c.size),
      entryPrice: rawToUsd(c.entry_price),
      exitPrice: c.exit_price ? rawToUsd(c.exit_price) : null,
      pnl: c.pnl !== null ? usdc(c.pnl) : null,
      fees: c.fees !== null ? usdc(c.fees) + usdc(c.open_fee) : null,
      payout: c.payout !== null ? usdc(c.payout) : null,
      kind: CLOSE_KINDS[c.close_kind ?? 0] ?? "close",
      openedAt: c.opened_at,
      closedAt: c.closed_at,
    }));
    return { positions, orders, history };
  },

  previewOpen(m, collateral, leverage, isLong, refPrice, withTriggers): OpenPreview | null {
    const p = params.get(m.id);
    if (!p || !(collateral > 0) || !(refPrice > 0) || !(leverage > 0)) return null;
    const c = toUsdcRaw(collateral);
    const size = sizeRaw(c, leverage, p);
    if (size <= 0n) return null;
    const openFee = bps(size, p.open_fee_bps, "up");
    const net = c - openFee;
    if (net <= 0n) return null;
    const maxProfit = bps(net, p.max_profit_bps, "down");
    let liq = 0n;
    try {
      liq = liquidationPrice({ is_long: isLong, size, collateral: net, entry_price: rawPrice(refPrice), max_profit: maxProfit, borrow_index: 0n, funding_index: 0n }, ZERO_STATE, p);
    } catch {
      liq = 0n;
    }
    const exec = chainCfg?.execFee ?? 0;
    return {
      size: usdc(size),
      openFee: usdc(openFee),
      extraFees: exec + (withTriggers ? exec : 0),
      netCollateral: usdc(net),
      leverage: Number(size) / Number(net),
      liqPrice: liq > 0n ? rawToUsd(liq) : null,
      maxPayout: usdc(net + maxProfit),
    };
  },

  async open(req) {
    const p = params.get(req.market);
    if (!p) return false;
    const collateral = toUsdcRaw(req.collateral);
    const size = sizeRaw(collateral, req.leverage, p);
    const ref = rawPrice(req.refPrice);
    const s = BigInt(Math.round(req.slippageBps * 100));
    const acceptable = req.isLong ? (ref * (1_000_000n + s)) / 1_000_000n : (ref * (1_000_000n - s)) / 1_000_000n;
    const res = await contractTx(`${req.isLong ? "Long" : "Short"} ${req.market} · $${usdc(size).toFixed(0)}`, (ex, trader) =>
      ex.request_open({ trader, market: req.market, is_long: req.isLong, collateral, size, acceptable_price: acceptable, tp: rawPrice(req.tp ?? 0), sl: rawPrice(req.sl ?? 0) }),
    );
    return !!res;
  },

  async close(pos, slippageBps) {
    const ref = rawPrice(pos.markPrice ?? pos.entryPrice);
    const s = BigInt(Math.round(slippageBps * 100));
    // Closing a long sells: accept down to ref·(1−s). Closing a short buys back: up to ref·(1+s).
    const acceptable = pos.isLong ? (ref * (1_000_000n - s)) / 1_000_000n : (ref * (1_000_000n + s)) / 1_000_000n;
    const res = await contractTx(`Close ${pos.isLong ? "long" : "short"} ${pos.market} #${pos.id}`, (ex) => ex.request_close({ position_id: BigInt(pos.id), acceptable_price: acceptable }));
    return !!res;
  },

  async setTriggers(pos, tp, sl) {
    const res = await contractTx(`Set TP/SL on #${pos.id}`, (ex) => ex.set_triggers({ position_id: BigInt(pos.id), tp: rawPrice(tp ?? 0), sl: rawPrice(sl ?? 0) }));
    return !!res;
  },

  async cancelOrder(o) {
    const res = await contractTx(`Cancel order #${o.id}`, (ex) => ex.cancel_order({ order_id: BigInt(o.id) }));
    return !!res;
  },

  async cancelClose(pos) {
    const res = await contractTx(`Cancel close of #${pos.id}`, (ex) => ex.cancel_close({ position_id: BigInt(pos.id) }));
    return !!res;
  },

  closeCancellableAt(pos) {
    return pos.closePendingSince && chainCfg ? pos.closePendingSince + chainCfg.orderExpiry : undefined;
  },

  Setup: AccountSetup,

  async needsSetup(address) {
    const a = await loadAccountInfo(address);
    return !a.exists || !a.hasUsdcTrust || a.usdc < 1;
  },

  async balance(address) {
    const a = await loadAccountInfo(address);
    return a.hasUsdcTrust ? a.usdc : null;
  },
};
