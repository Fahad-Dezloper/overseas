import { describe, expect, it } from "vitest";
import { PRICE_SCALE, RATE_SCALE, YEAR } from "./constants.js";
import {
  accrue,
  assetsForShares,
  bps,
  closePreview,
  deviationBps,
  health,
  liquidationPrice,
  type MarketParams,
  type MarketStateLike,
  mulDiv,
  normalizePrice,
  openPreview,
  owed,
  pnl,
  type PositionLike,
  sharesForDeposit,
  sideLiability,
  sidePnl,
} from "./math.js";

const USDC = 10_000_000n;
const side = (size = 0n, units = 0n, collateral = 0n, max_profit = 0n) => ({ size, units, collateral, max_profit });
const emptyState = (): MarketStateLike => ({ long: side(), short: side(), borrow_index: 0n, funding_index: 0n, last_accrual: 0n });

/** Same as `market_cfg` in the exchange's Rust test harness. */
const market = (over: Partial<MarketParams> = {}): MarketParams => ({
  max_leverage: 25,
  min_collateral: 10n * USDC,
  open_fee_bps: 5,
  close_fee_bps: 5,
  maintenance_margin_bps: 50,
  liquidation_fee_bps: 25,
  max_oi_long: 1_000_000n * USDC,
  max_oi_short: 1_000_000n * USDC,
  borrow_rate: 0n,
  funding_factor: 0n,
  max_profit_bps: 90_000,
  ...over,
});

describe("fx-math parity (vectors from fx-math/src/test.rs)", () => {
  it("mulDiv rounds floor/ceil like the contract", () => {
    expect(mulDiv(10n, 1n, 3n, "down")).toBe(3n);
    expect(mulDiv(10n, 1n, 3n, "up")).toBe(4n);
    expect(mulDiv(9n, 1n, 3n, "up")).toBe(3n);
    expect(mulDiv(-10n, 1n, 3n, "down")).toBe(-4n);
    expect(mulDiv(-10n, 1n, 3n, "up")).toBe(-3n);
    expect(mulDiv(10n, -1n, 3n, "down")).toBe(-4n);
    expect(() => mulDiv(1n, 1n, 0n, "down")).toThrow();
  });

  it("bps", () => {
    expect(bps(10_000_000_000n, 6, "up")).toBe(6_000_000n);
    expect(bps(1n, 1, "up")).toBe(1n);
    expect(bps(1n, 1, "down")).toBe(0n);
  });

  it("normalizes prices and measures deviation", () => {
    expect(normalizePrice(1_0000000n, 7)).toBe(PRICE_SCALE);
    expect(normalizePrice(10n ** 18n, 18)).toBe(PRICE_SCALE);
    expect(deviationBps(101n, 100n)).toBe(100n);
    expect(deviationBps(99n, 100n)).toBe(100n);
    expect(deviationBps(100n, 100n)).toBe(0n);
  });

  it("pnl favours the vault", () => {
    const size = 10_000_000_000n;
    const up = (PRICE_SCALE * 101n) / 100n;
    expect(pnl(size, PRICE_SCALE, up, true)).toBe(10_0000000n);
    expect(pnl(size, PRICE_SCALE, up, false)).toBe(-10_0000000n);
    expect(pnl(1n, 3n, 4n, true)).toBe(0n);
    expect(pnl(1n, 3n, 4n, false)).toBe(-1n);
  });
});

describe("fees (vectors from exchange/src/test/fees.rs)", () => {
  it("borrow fee: 1000 USDC at 25% utilisation of a 10%/yr market for one day", () => {
    const m = market({ max_oi_long: 2_000n * USDC, max_oi_short: 2_000n * USDC, borrow_rate: RATE_SCALE / 10n / YEAR });
    const st0: MarketStateLike = { ...emptyState(), long: side(1_000n * USDC) };
    const p: PositionLike = { is_long: true, size: 1_000n * USDC, collateral: 0n, entry_price: PRICE_SCALE, max_profit: 0n, borrow_index: 0n, funding_index: 0n };
    const st = accrue(st0, m, 86_400n);
    const ceil = (a: bigint, b: bigint) => (a + b - 1n) / b;
    const index = ceil(m.borrow_rate * 86_400n * 2_500n, 10_000n);
    expect(st.borrow_index).toBe(index);
    expect(owed(p, st).borrow).toBe(ceil(1_000n * USDC * index, RATE_SCALE));
    expect(Number(owed(p, st).borrow - 684_932n)).toBeLessThanOrEqual(2);
  });

  it("funding: the bigger side pays, the smaller receives", () => {
    const m = market({ funding_factor: RATE_SCALE / YEAR });
    const st = accrue({ ...emptyState(), long: side(3_000n * USDC), short: side(1_000n * USDC) }, m, 86_400n);
    const base = { size: 1_000n * USDC, collateral: 0n, entry_price: PRICE_SCALE, max_profit: 0n, borrow_index: 0n, funding_index: 0n };
    const longOwes = owed({ ...base, is_long: true }, st).funding;
    const shortOwes = owed({ ...base, is_long: false }, st).funding;
    expect(longOwes).toBeGreaterThan(0n);
    expect(shortOwes).toBeLessThan(0n);
    // half the OI is skew: 50%/yr for one day on 1000 USDC ≈ 1.37 USDC
    expect(Number(longOwes)).toBeCloseTo(13_698_630, -2);
  });
});

describe("positions", () => {
  const m = market();
  const entry = 108_000_000_000_000n; // 1.08
  const open = openPreview(100n * USDC, 2_000n * USDC, m);
  const pos = (is_long: boolean): PositionLike => ({
    is_long,
    size: 2_000n * USDC,
    collateral: open.collateral,
    entry_price: entry,
    max_profit: open.maxProfit,
    borrow_index: 0n,
    funding_index: 0n,
  });

  it("open fee and net collateral", () => {
    expect(open.openFee).toBe(1n * USDC); // 5 bps of 2000
    expect(open.collateral).toBe(99n * USDC);
    expect(open.maxProfit).toBe(891n * USDC);
  });

  it("liquidation price is the exact boundary of the health check", () => {
    for (const isLong of [true, false]) {
      const p = pos(isLong);
      const liq = liquidationPrice(p, emptyState(), m);
      expect(health(p, emptyState(), m, liq).liquidatable).toBe(true);
      expect(health(p, emptyState(), m, isLong ? liq + 1n : liq - 1n).liquidatable).toBe(false);
      // ~20x leverage with 0.5% maintenance: liquidation about 4.45% away from entry
      const move = Number(isLong ? entry - liq : liq - entry) / Number(entry);
      expect(move).toBeGreaterThan(0.044);
      expect(move).toBeLessThan(0.046);
    }
  });

  it("close payout matches the e2e testnet run (EUR 1.0820 -> 1.0880, 20x long)", () => {
    // deployments/testnet.json e2e: 100 USDC collateral, 2,000 notional, 3 bps fees on EUR.
    const eur = market({ open_fee_bps: 3, close_fee_bps: 3 });
    const o = openPreview(1_000_000_000n, 20_000_000_000n, eur);
    const p: PositionLike = { is_long: true, size: 20_000_000_000n, collateral: o.collateral, entry_price: 108_200_000_000_000n, max_profit: o.maxProfit, borrow_index: 0n, funding_index: 0n };
    const c = closePreview(p, emptyState(), eur, 108_800_000_000_000n);
    expect(c.pnl).toBe(110_905_730n); // floor(2000e7 * 0.006 / 1.082)
    expect(c.closeFee).toBe(6_000_000n);
    expect(c.payout).toBe(o.collateral + c.pnl - c.closeFee);
  });

  it("payout is capped at collateral + max profit and floored at 0", () => {
    const p = pos(true);
    expect(closePreview(p, emptyState(), m, entry * 10n).payout).toBe(p.collateral + p.max_profit);
    expect(closePreview(p, emptyState(), m, entry / 2n).payout).toBe(0n);
  });
});

describe("vault", () => {
  it("share math with virtual offsets", () => {
    expect(sharesForDeposit(5_000_000_000_000n, 0n, 0n)).toBe(5_000_000_000_000n * 1_000_000n);
    const shares = 5_000_000_000_000_000_000n;
    expect(assetsForShares(shares, shares, 5_000_849_565_378n)).toBe(5_000_849_565_377n);
  });

  it("side PnL rounds for the vault and is clamped by collateral and cap", () => {
    const units = mulDiv(1_000n * USDC, PRICE_SCALE, PRICE_SCALE, "down");
    const s = side(1_000n * USDC, units, 50n * USDC, 450n * USDC);
    expect(sidePnl(s, (PRICE_SCALE * 11n) / 10n, true)).toBe(100n * USDC);
    expect(sidePnl(s, (PRICE_SCALE * 11n) / 10n, false)).toBe(-100n * USDC);
    expect(sideLiability(s, (PRICE_SCALE * 11n) / 10n, false)).toBe(-50n * USDC);
    expect(sideLiability(s, PRICE_SCALE * 2n, true)).toBe(450n * USDC);
  });
});
