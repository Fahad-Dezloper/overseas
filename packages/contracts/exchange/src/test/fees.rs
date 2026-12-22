use super::*;
use crate::market::YEAR;
use fx_math::RATE_SCALE;

const DAY: u64 = 86_400;
const EXEC_FEE: i128 = crate::DEFAULT_EXEC_FEE;

/// 10% per year at full utilisation, small OI caps so utilisation is easy to reason about.
fn borrow_market(t: &T) -> i128 {
    let mut c = market_cfg(25);
    c.max_oi_long = 2_000 * USDC;
    c.max_oi_short = 2_000 * USDC;
    c.borrow_rate = RATE_SCALE / 10 / YEAR;
    t.ex.set_market(&eur(), &c);
    c.borrow_rate
}

fn funding_market(t: &T) {
    let mut c = market_cfg(25);
    c.funding_factor = RATE_SCALE / YEAR; // 100% per year at full skew
    t.ex.set_market(&eur(), &c);
}

fn ceil_div(a: i128, b: i128) -> i128 {
    (a + b - 1) / b
}

#[test]
fn borrow_fee_accrues_with_time_and_utilisation() {
    let t = setup();
    let rate = borrow_market(&t);
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    assert_eq!(t.ex.position_fees(&id).borrow, 0);

    t.advance(DAY);
    // 1000 open of 4000 caps = 25% utilisation
    let index = ceil_div(rate * DAY as i128 * 2_500, 10_000);
    let expected = ceil_div(1_000 * USDC * index, RATE_SCALE);
    let fees = t.ex.position_fees(&id);
    assert_eq!(fees.borrow, expected);
    // ≈ 1000 × 10% × 25% / 365 = 0.0685 USDC
    assert!((fees.borrow - 684_932).abs() <= 2, "{}", fees.borrow);
    assert_eq!(fees.funding, 0);

    // twice the time, twice the fee (± rounding)
    t.advance(DAY);
    assert!((t.ex.position_fees(&id).borrow - 2 * expected).abs() <= 2);

    let vault_before = t.ex.balances().vault_assets;
    let payout = t.close(id, P14);
    let p_collateral = 100 * USDC - USDC / 2;
    let borrow = payout - (p_collateral - USDC / 2);
    assert!(borrow < 0 && -borrow >= 2 * expected, "borrow fee not charged: {borrow}");
    assert!(t.ex.balances().vault_assets > vault_before);
    t.assert_conserved();
}

#[test]
fn utilisation_raises_borrow_rate() {
    let t = setup();
    borrow_market(&t);
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let a = t.user(100 * USDC + EXEC_FEE);
    let b = t.user(200 * USDC + EXEC_FEE);
    let pa = t.open(&a, &eur(), true, 100 * USDC, 500 * USDC, P14);
    t.advance(DAY);
    let low = t.ex.position_fees(&pa).borrow;
    let st = t.ex.market_state(&eur());
    t.open(&b, &eur(), false, 200 * USDC, 1_500 * USDC, P14);
    let mid = t.ex.position_fees(&pa).borrow;
    t.advance(DAY);
    let high = t.ex.position_fees(&pa).borrow - mid;
    // utilisation went from 12.5% to 50%: the second day costs 4x the first
    assert!(st.borrow_index > 0);
    assert!((high - 4 * low).abs() <= 4, "low {low} high {high}");
}

#[test]
fn funding_bigger_side_pays_smaller_side() {
    let t = setup();
    funding_market(&t);
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let l = t.user(300 * USDC + 2 * EXEC_FEE);
    let s = t.user(100 * USDC + 2 * EXEC_FEE);
    let long = t.open(&l, &eur(), true, 300 * USDC, 3_000 * USDC, P14);
    // the short's order fills one round later, with longs alone paying for that round
    let short = t.open(&s, &eur(), false, 100 * USDC, 1_000 * USDC, P14);
    let long_start = t.ex.position_fees(&long).funding;
    t.advance(DAY);
    let lf = t.ex.position_fees(&long).funding - long_start;
    let sf = t.ex.position_fees(&short).funding;
    assert!(lf > 0, "longs (bigger side) must pay: {lf}");
    assert!(sf < 0, "shorts (smaller side) must receive: {sf}");
    // same rate per unit of size: 3000 vs 1000 notional
    assert!((lf + 3 * sf).abs() <= 4, "lf {lf} sf {sf}");
    // skew 50% × 100%/yr for a day on 3000 ≈ 4.11 USDC
    assert!((lf - 3_000 * USDC / 2 / 365).abs() <= 3, "{lf}");

    let vault_before = t.ex.balances().vault_assets;
    t.close(long, P14);
    t.close(short, P14);
    // vault keeps the funding difference plus fees
    assert!(t.ex.balances().vault_assets > vault_before);
    t.assert_conserved();
}

#[test]
fn funding_flips_with_skew() {
    let t = setup();
    funding_market(&t);
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let l = t.user(100 * USDC + EXEC_FEE);
    let s = t.user(400 * USDC + EXEC_FEE);
    let long = t.open(&l, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    let short = t.open(&s, &eur(), false, 400 * USDC, 4_000 * USDC, P14);
    let (l0, s0) = (t.ex.position_fees(&long).funding, t.ex.position_fees(&short).funding);
    t.advance(DAY);
    assert!(t.ex.position_fees(&long).funding < l0, "long should now receive");
    assert!(t.ex.position_fees(&short).funding > s0, "short should now pay");
}

#[test]
fn rate_change_accrues_old_rate_first() {
    let t = setup();
    borrow_market(&t);
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.advance(DAY);
    let one_day = t.ex.position_fees(&id).borrow;
    let mut c = t.ex.market(&eur());
    c.borrow_rate = 0;
    t.ex.set_market(&eur(), &c);
    t.advance(DAY);
    assert_eq!(t.ex.position_fees(&id).borrow, one_day);
}

#[test]
fn fees_can_exceed_collateral_without_breaking_accounting() {
    let t = setup();
    let mut c = market_cfg(25);
    c.max_oi_long = 1_000 * USDC;
    c.max_oi_short = 1_000 * USDC;
    c.borrow_rate = crate::market::MAX_RATE_PER_SECOND;
    t.ex.set_market(&eur(), &c);
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.advance(365 * DAY);
    assert!(t.ex.position_fees(&id).borrow > 100 * USDC);
    assert_eq!(t.close(id, P14), 0);
    t.assert_conserved();
}
