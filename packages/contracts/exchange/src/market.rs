//! Per-market risk and fee configuration.
use fx_math::{BPS, RATE_SCALE};
use soroban_sdk::{contracttype, Env, Symbol};

use crate::errors::Error;
use crate::oracle::AdapterClient;
use crate::storage::{self, Key};

/// Seconds in a 365-day year.
pub const YEAR: i128 = 31_536_000;
/// Upper bound for borrow and funding rates: 1000% per year.
pub const MAX_RATE_PER_SECOND: i128 = 10 * RATE_SCALE / YEAR;
pub const MAX_LEVERAGE: u32 = 100;
pub const MAX_TRADE_FEE_BPS: u32 = 100;
/// 1000% of collateral.
pub const MAX_PROFIT_BPS: u32 = 100_000;

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MarketConfig {
    /// Maximum size / collateral, as a whole multiple (e.g. 25 = 25x).
    pub max_leverage: u32,
    /// Minimum collateral per position after the open fee (USDC).
    pub min_collateral: i128,
    pub open_fee_bps: u32,
    pub close_fee_bps: u32,
    /// Liquidatable when equity < size * maintenance_margin_bps.
    pub maintenance_margin_bps: u32,
    /// Paid to the liquidator out of the position's collateral, as bps of size.
    pub liquidation_fee_bps: u32,
    /// Open-interest caps in USDC notional.
    pub max_oi_long: i128,
    pub max_oi_short: i128,
    /// Borrow fee per second at 100% utilisation of the OI caps, RATE_SCALE.
    pub borrow_rate: i128,
    /// Funding per second at 100% skew (all OI on one side), RATE_SCALE.
    pub funding_factor: i128,
    /// Maximum profit per position, as bps of its collateral.
    pub max_profit_bps: u32,
    /// New positions allowed. Closing and liquidation always work.
    pub enabled: bool,
}

pub fn validate(c: &MarketConfig) -> Result<(), Error> {
    let fees_at_max_leverage = (c.maintenance_margin_bps as u64 + c.open_fee_bps as u64 + c.close_fee_bps as u64) * c.max_leverage as u64;
    let ok = (1..=MAX_LEVERAGE).contains(&c.max_leverage)
        && c.min_collateral > 0
        && c.open_fee_bps <= MAX_TRADE_FEE_BPS
        && c.close_fee_bps <= MAX_TRADE_FEE_BPS
        && c.maintenance_margin_bps > 0
        // a fresh position at max leverage must start above maintenance margin after fees
        && fees_at_max_leverage < BPS as u64
        && c.liquidation_fee_bps <= c.maintenance_margin_bps
        && c.max_oi_long >= 0
        && c.max_oi_short >= 0
        && (0..=MAX_RATE_PER_SECOND).contains(&c.borrow_rate)
        && (0..=MAX_RATE_PER_SECOND).contains(&c.funding_factor)
        && (1..=MAX_PROFIT_BPS).contains(&c.max_profit_bps);
    if ok {
        Ok(())
    } else {
        Err(Error::BadConfig)
    }
}

pub fn get(env: &Env, market: &Symbol) -> Result<MarketConfig, Error> {
    storage::get_persistent(env, &Key::Market(market.clone())).ok_or(Error::UnknownMarket)
}

/// Add or update a market. The market must already be configured in the oracle adapter.
pub fn set(env: &Env, market: Symbol, cfg: MarketConfig) -> Result<(), Error> {
    validate(&cfg)?;
    let adapter = AdapterClient::new(env, &storage::config(env).adapter);
    if adapter.try_is_open(&market).is_err() {
        return Err(Error::UnknownMarket);
    }
    let mut list = storage::markets(env);
    if let Ok(old) = get(env, &market) {
        // Accrue fees under the old rates before they change.
        let mut st = storage::market_state(env, &market);
        crate::fees::accrue(&mut st, &old, env.ledger().timestamp())?;
        storage::set_market_state(env, &market, &st);
    }
    if !list.contains(&market) {
        list.push_back(market.clone());
        storage::set_markets(env, &list);
        let st = storage::MarketState { last_accrual: env.ledger().timestamp(), ..Default::default() };
        storage::set_market_state(env, &market, &st);
    }
    storage::set_persistent(env, &Key::Market(market), &cfg);
    Ok(())
}
