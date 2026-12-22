use super::*;

#[test]
fn mul_div_rounding() {
    assert_eq!(mul_div(10, 1, 3, Round::Down), Some(3));
    assert_eq!(mul_div(10, 1, 3, Round::Up), Some(4));
    assert_eq!(mul_div(9, 1, 3, Round::Up), Some(3));
    // negative: Down = floor, Up = ceil
    assert_eq!(mul_div(-10, 1, 3, Round::Down), Some(-4));
    assert_eq!(mul_div(-10, 1, 3, Round::Up), Some(-3));
    assert_eq!(mul_div(10, -1, 3, Round::Down), Some(-4));
    assert_eq!(mul_div(1, 1, 0, Round::Down), None);
    assert_eq!(mul_div(i128::MAX, 2, 1, Round::Down), None);
}

#[test]
fn bps() {
    assert_eq!(bps_of(10_000_000_000, 6, Round::Up), Some(6_000_000)); // 0.06% of 1,000 USDC = 0.6 USDC
    assert_eq!(bps_of(1, 1, Round::Up), Some(1));
    assert_eq!(bps_of(1, 1, Round::Down), Some(0));
}

#[test]
fn normalize() {
    assert_eq!(normalize_price(1_0000000, 7), Some(PRICE_SCALE));
    assert_eq!(normalize_price(PRICE_SCALE, 14), Some(PRICE_SCALE));
    assert_eq!(normalize_price(1_000_000_000_000_000_000, 18), Some(PRICE_SCALE));
}

#[test]
fn deviation() {
    assert_eq!(deviation_bps(101, 100), Some(100)); // 1%
    assert_eq!(deviation_bps(99, 100), Some(100));
    assert_eq!(deviation_bps(100, 100), Some(0));
    assert_eq!(deviation_bps(100, 0), None);
}

#[test]
fn pnl_long_short() {
    let size = 10_000_000_000; // 1,000 USDC notional
    let e = PRICE_SCALE; // 1.0
    let up = PRICE_SCALE * 101 / 100; // +1%
    assert_eq!(pnl(size, e, up, true), Some(10_0000000));
    assert_eq!(pnl(size, e, up, false), Some(-10_0000000));
    // rounding favours the vault
    assert_eq!(pnl(1, 3, 4, true), Some(0)); // 1/3 rounds down
    assert_eq!(pnl(1, 3, 4, false), Some(-1)); // -1/3 floors to -1
    assert_eq!(pnl(size, 0, up, true), None);
}
