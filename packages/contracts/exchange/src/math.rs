//! Checked arithmetic that maps overflow to a contract error.
use fx_math::{mul_div as fx_mul_div, Round, PRICE_SCALE};

use crate::errors::Error;
use crate::storage::Side;

pub fn add(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_add(b).ok_or(Error::Overflow)
}

pub fn sub(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_sub(b).ok_or(Error::Overflow)
}

pub fn mul_div(a: i128, b: i128, d: i128, round: Round) -> Result<i128, Error> {
    fx_mul_div(a, b, d, round).ok_or(Error::Overflow)
}

#[allow(dead_code)] // used from Phase 1.5
pub fn bps(amount: i128, bps: u32, round: Round) -> Result<i128, Error> {
    mul_div(amount, bps as i128, fx_math::BPS, round)
}

/// Unrealised PnL of a whole market side at `price`, rounded in the vault's favour.
/// Exact aggregate of `fx_math::pnl` over the side's positions, up to per-position rounding.
pub fn side_pnl(side: &Side, price: i128, is_long: bool) -> Result<i128, Error> {
    if side.size == 0 {
        return Ok(0);
    }
    if is_long {
        let value = mul_div(side.units, price, PRICE_SCALE, Round::Down)?;
        sub(value, side.size)
    } else {
        let value = mul_div(side.units, price, PRICE_SCALE, Round::Up)?;
        sub(side.size, value)
    }
}

/// Side PnL as the vault sees it: losses count only up to the side's collateral (the vault can't
/// collect more), profits only up to the side's capped payout.
pub fn side_liability(side: &Side, price: i128, is_long: bool) -> Result<i128, Error> {
    let pnl = side_pnl(side, price, is_long)?;
    Ok(pnl.clamp(-side.collateral, side.max_profit))
}
