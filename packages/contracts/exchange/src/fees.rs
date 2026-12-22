//! Fees: trading fee split, borrow fee and skew-based funding.
//!
//! Borrow and funding use cumulative per-market indices (per unit of size, RATE_SCALE). A position
//! stores the indices at open; what it owes is size × (index now − index at open).
//!
//! - Borrow: index grows at `borrow_rate × utilisation`, utilisation = open interest / OI caps.
//!   Paid by every position to the vault.
//! - Funding: index grows at `funding_factor × (long OI − short OI) / total OI`. Longs pay when the
//!   index rises, shorts when it falls, so the bigger side always pays the smaller side. Both sides
//!   pay/receive the same rate per unit of size; the bigger side pays on more size than the smaller
//!   side receives, and the difference goes to the vault, so funding never costs the vault money.
use fx_math::{Round, BPS, RATE_SCALE};
use soroban_sdk::contracttype;

use crate::errors::Error;
use crate::market::MarketConfig;
use crate::math::{add, bps, mul_div, sub};
use crate::storage::{MarketState, Position};

/// Split a collected trading fee into (vault part, protocol part). The protocol part rounds down.
pub fn split(fee: i128, protocol_fee_bps: u32) -> Result<(i128, i128), Error> {
    let protocol = bps(fee, protocol_fee_bps, Round::Down)?;
    Ok((sub(fee, protocol)?, protocol))
}

/// Utilisation of the market's open-interest caps, in bps (0..=10_000).
pub fn utilization_bps(st: &MarketState, m: &MarketConfig) -> Result<i128, Error> {
    let caps = add(m.max_oi_long, m.max_oi_short)?;
    if caps == 0 {
        return Ok(0);
    }
    let oi = add(st.long.size, st.short.size)?;
    Ok(mul_div(oi, BPS, caps, Round::Up)?.min(BPS))
}

/// Advance the borrow and funding indices to `now` using the current open interest.
/// Must run before any change to open interest or market config.
pub fn accrue(st: &mut MarketState, m: &MarketConfig, now: u64) -> Result<(), Error> {
    let elapsed = now.saturating_sub(st.last_accrual) as i128;
    if elapsed == 0 {
        return Ok(());
    }
    let util = utilization_bps(st, m)?;
    let borrow = mul_div(m.borrow_rate.checked_mul(elapsed).ok_or(Error::Overflow)?, util, BPS, Round::Up)?;
    st.borrow_index = add(st.borrow_index, borrow)?;

    let total = add(st.long.size, st.short.size)?;
    if total > 0 {
        let skew = sub(st.long.size, st.short.size)?;
        let funding = mul_div(m.funding_factor.checked_mul(elapsed).ok_or(Error::Overflow)?, skew, total, Round::Down)?;
        st.funding_index = add(st.funding_index, funding)?;
    }
    st.last_accrual = now;
    Ok(())
}

#[contracttype]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PositionFees {
    /// Borrow fee owed (≥ 0).
    pub borrow: i128,
    /// Funding owed; negative means the position receives funding.
    pub funding: i128,
}

/// Fees a position owes against already-accrued market indices. Rounded against the trader.
pub fn owed(p: &Position, st: &MarketState) -> Result<PositionFees, Error> {
    let borrow = mul_div(p.size, sub(st.borrow_index, p.borrow_index)?, RATE_SCALE, Round::Up)?;
    let delta = sub(st.funding_index, p.funding_index)?;
    let delta = if p.is_long { delta } else { -delta };
    let funding = mul_div(p.size, delta, RATE_SCALE, Round::Up)?;
    Ok(PositionFees { borrow, funding })
}
