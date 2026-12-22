//! Fixed-point helpers shared by every OrbitFX contract.
//!
//! Conventions (used everywhere, never mixed):
//! - Prices: i128 with `PRICE_DECIMALS` (14) decimals, asset priced in USD.
//! - Token amounts (USDC): i128 in the token's 7 decimals ("stroops").
//! - Rates and fees: basis points (1 bp = 0.01%) or `RATE_SCALE` (1e18) for per-second rates
//!   (1e18 keeps a 1% APR rate exact to ~9 significant digits).
//!
//! All helpers return `None` on overflow or division by zero; callers turn that into a contract error.
#![no_std]

pub const PRICE_DECIMALS: u32 = 14;
pub const PRICE_SCALE: i128 = 100_000_000_000_000; // 1e14
pub const BPS: i128 = 10_000;
pub const RATE_SCALE: i128 = 1_000_000_000_000_000_000; // 1e18

/// Rounding direction. Always round against the trader and in favour of the vault.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Round {
    Down,
    Up,
}

/// a * b / d with explicit rounding. Uses i128 throughout; returns None on overflow or d == 0.
pub fn mul_div(a: i128, b: i128, d: i128, round: Round) -> Option<i128> {
    if d == 0 {
        return None;
    }
    let p = a.checked_mul(b)?;
    let q = p / d;
    let r = p % d;
    if r == 0 || round == Round::Down {
        // Rust division truncates toward zero; for negative results "Down" must mean floor.
        if r != 0 && ((p < 0) != (d < 0)) {
            return q.checked_sub(1);
        }
        return Some(q);
    }
    // Round::Up means ceiling.
    if (p < 0) != (d < 0) {
        Some(q)
    } else {
        q.checked_add(1)
    }
}

/// amount * bps / 10_000
pub fn bps_of(amount: i128, bps: i128, round: Round) -> Option<i128> {
    mul_div(amount, bps, BPS, round)
}

/// Rescale a price from `from_decimals` to PRICE_DECIMALS.
pub fn normalize_price(price: i128, from_decimals: u32) -> Option<i128> {
    if from_decimals == PRICE_DECIMALS {
        return Some(price);
    }
    if from_decimals < PRICE_DECIMALS {
        let f = 10i128.checked_pow(PRICE_DECIMALS - from_decimals)?;
        price.checked_mul(f)
    } else {
        let f = 10i128.checked_pow(from_decimals - PRICE_DECIMALS)?;
        Some(price / f)
    }
}

/// Absolute relative difference |a - b| / b in basis points (rounded up). b must be > 0.
pub fn deviation_bps(a: i128, b: i128) -> Option<i128> {
    if b <= 0 || a <= 0 {
        return None;
    }
    let diff = (a - b).checked_abs()?;
    mul_div(diff, BPS, b, Round::Up)
}

/// PnL in token units of a position.
/// size_usd: notional in token units (USDC 7 decimals). Long profits when exit > entry.
pub fn pnl(size: i128, entry_price: i128, exit_price: i128, is_long: bool) -> Option<i128> {
    if entry_price <= 0 || exit_price <= 0 || size < 0 {
        return None;
    }
    let delta = if is_long { exit_price.checked_sub(entry_price)? } else { entry_price.checked_sub(exit_price)? };
    // Round down: profits are rounded toward the vault (a negative result floors to a bigger loss).
    mul_div(size, delta, entry_price, Round::Down)
}

#[cfg(test)]
mod test;

/// SEP-40 oracle types and client, matching Reflector's on-chain interface
/// (`lastprice`, `price`, `decimals`, `resolution`, `base`, `assets`).
pub mod sep40 {
    use soroban_sdk::{contractclient, contracttype, Address, Env, Symbol, Vec};

    #[contracttype]
    #[derive(Clone, Debug, PartialEq, Eq)]
    pub enum Asset {
        Stellar(Address),
        Other(Symbol),
    }

    #[contracttype]
    #[derive(Clone, Debug, PartialEq, Eq)]
    pub struct PriceData {
        pub price: i128,
        pub timestamp: u64,
    }

    #[allow(dead_code)]
    #[contractclient(name = "Sep40Client")]
    pub trait Sep40 {
        fn base(env: Env) -> Asset;
        fn assets(env: Env) -> Vec<Asset>;
        fn decimals(env: Env) -> u32;
        fn resolution(env: Env) -> u32;
        fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
        fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
    }
}
