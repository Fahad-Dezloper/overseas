//! OrbitFX exchange: a USDC liquidity vault that is the counterparty to leveraged FX and gold
//! perpetual positions priced by Reflector through the oracle adapter.
//!
//! Module map:
//! - `vault`: LP deposits, cooldown withdrawals, NAV and share math
//! - `market`: per-market risk and fee configuration
//! - `admin`: global parameters, pause, roles
//! - `storage`: storage layout and accessors
//! - `math`: checked arithmetic and aggregate PnL
//! - `oracle`: oracle adapter client
//! - `events`, `errors`
#![no_std]

mod admin;
mod errors;
mod events;
mod market;
mod math;
mod oracle;
mod storage;
mod vault;

pub use errors::Error;
pub use market::MarketConfig;
pub use oracle::Quote;
pub use storage::{Balances, Config, MarketState, PendingWithdrawal, Side};
pub use vault::VaultInfo;

use soroban_sdk::{contract, contractimpl, Address, Env, Symbol, Vec};

pub const DEFAULT_WITHDRAW_COOLDOWN: u64 = 3_600;
pub const DEFAULT_ORDER_EXPIRY: u64 = 900;
/// 0.1 USDC.
pub const DEFAULT_EXEC_FEE: i128 = 1_000_000;
pub const DEFAULT_PROTOCOL_FEE_BPS: u32 = 2_000;

#[contract]
pub struct Exchange;

#[contractimpl]
impl Exchange {
    pub fn __constructor(env: Env, admin: Address, usdc: Address, adapter: Address) {
        let cfg = Config {
            fee_recipient: admin.clone(),
            admin,
            usdc,
            adapter,
            protocol_fee_bps: DEFAULT_PROTOCOL_FEE_BPS,
            exec_fee: DEFAULT_EXEC_FEE,
            withdraw_cooldown: DEFAULT_WITHDRAW_COOLDOWN,
            order_expiry: DEFAULT_ORDER_EXPIRY,
        };
        storage::set_config(&env, &cfg);
        storage::set_balances(&env, &Balances::default());
        storage::bump_instance(&env);
    }

    // ---------------------------------------------------------------- vault

    /// Deposit USDC into the vault; returns the LP shares minted.
    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, Error> {
        storage::bump_instance(&env);
        vault::deposit(&env, from, amount)
    }

    /// Queue shares for withdrawal; returns the time after which `withdraw` succeeds.
    pub fn request_withdraw(env: Env, owner: Address, shares: i128) -> Result<u64, Error> {
        storage::bump_instance(&env);
        vault::request_withdraw(&env, owner, shares)
    }

    /// Return queued shares to the owner's balance.
    pub fn cancel_withdraw(env: Env, owner: Address) -> Result<i128, Error> {
        storage::bump_instance(&env);
        vault::cancel_withdraw(&env, owner)
    }

    /// Redeem queued shares after the cooldown; returns the USDC paid out.
    pub fn withdraw(env: Env, owner: Address) -> Result<i128, Error> {
        storage::bump_instance(&env);
        vault::withdraw(&env, owner)
    }

    pub fn vault(env: Env) -> Result<VaultInfo, Error> {
        vault::info(&env)
    }

    pub fn shares(env: Env, owner: Address) -> i128 {
        storage::shares(&env, &owner)
    }

    /// Queued withdrawal of `owner`: empty or exactly one entry.
    pub fn pending_withdrawal(env: Env, owner: Address) -> Vec<PendingWithdrawal> {
        let mut v = Vec::new(&env);
        if let Some(w) = storage::withdrawal(&env, &owner) {
            v.push_back(w);
        }
        v
    }

    pub fn balances(env: Env) -> Balances {
        storage::balances(&env)
    }

    pub fn config(env: Env) -> Config {
        storage::config(&env)
    }

    // ---------------------------------------------------------------- admin

    /// Add or update a market (admin). The market must exist in the oracle adapter.
    pub fn set_market(env: Env, market: Symbol, cfg: MarketConfig) -> Result<(), Error> {
        storage::bump_instance(&env);
        admin::require_admin(&env);
        let enabled = cfg.enabled;
        market::set(&env, market.clone(), cfg)?;
        events::MarketSet { market, enabled }.publish(&env);
        Ok(())
    }

    /// Global parameters (admin).
    pub fn set_params(env: Env, protocol_fee_bps: u32, exec_fee: i128, withdraw_cooldown: u64, order_expiry: u64) -> Result<(), Error> {
        storage::bump_instance(&env);
        admin::set_params(&env, protocol_fee_bps, exec_fee, withdraw_cooldown, order_expiry)
    }

    /// Pause new risk: deposits and new positions. Closing, liquidations and withdrawals continue.
    pub fn set_paused(env: Env, paused: bool) {
        storage::bump_instance(&env);
        admin::set_paused(&env, paused)
    }

    /// Hand over the admin role; both the current and the new admin must sign.
    pub fn set_admin(env: Env, new_admin: Address) {
        storage::bump_instance(&env);
        admin::set_admin(&env, new_admin)
    }

    pub fn set_fee_recipient(env: Env, recipient: Address) {
        storage::bump_instance(&env);
        admin::set_fee_recipient(&env, recipient)
    }

    pub fn is_paused(env: Env) -> bool {
        storage::paused(&env)
    }

    pub fn market(env: Env, market: Symbol) -> Result<MarketConfig, Error> {
        market::get(&env, &market)
    }

    pub fn markets(env: Env) -> Vec<Symbol> {
        storage::markets(&env)
    }

    pub fn market_state(env: Env, market: Symbol) -> MarketState {
        storage::market_state(&env, &market)
    }
}

#[cfg(test)]
mod test;
