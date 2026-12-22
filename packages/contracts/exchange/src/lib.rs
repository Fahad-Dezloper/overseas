//! OrbitFX exchange: a USDC liquidity vault that is the counterparty to leveraged FX and gold
//! perpetual positions priced by Reflector through the oracle adapter.
//!
//! Module map:
//! - `vault`: LP deposits, cooldown withdrawals, NAV and share math
//! - `market`: per-market risk and fee configuration
//! - `admin`: global parameters, pause, roles
//! - `orders`: two-step opening (request, execute at the next oracle round, refund, cancel)
//! - `position`: two-step closing and settlement against the vault
//! - `liquidation`: liquidations and take-profit / stop-loss triggers
//! - `fees`: trading fee split, borrow fee and skew-based funding indices
//! - `storage`: storage layout and accessors
//! - `math`: checked arithmetic and aggregate PnL
//! - `oracle`: oracle adapter client
//! - `events`, `errors`
#![no_std]

mod admin;
mod errors;
mod events;
mod fees;
mod liquidation;
mod market;
mod math;
mod oracle;
mod orders;
mod position;
mod storage;
mod vault;

pub use errors::Error;
pub use fees::PositionFees;
pub use liquidation::Health;
pub use market::MarketConfig;
pub use oracle::Quote;
pub use orders::{reason, OpenResult};
pub use position::{CloseKind, CloseResult};
pub use storage::{Balances, Config, MarketState, Order, PendingWithdrawal, Position, Side};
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

    // ---------------------------------------------------------------- trading

    /// Request a new position. Escrows `collateral` plus the execution fee; the order fills at the
    /// first oracle round after this call. `tp`/`sl` are optional trigger prices (0 = unset).
    pub fn request_open(
        env: Env,
        trader: Address,
        market: Symbol,
        is_long: bool,
        collateral: i128,
        size: i128,
        acceptable_price: i128,
        tp: i128,
        sl: i128,
    ) -> Result<u64, Error> {
        storage::bump_instance(&env);
        orders::request_open(&env, trader, market, is_long, collateral, size, acceptable_price, tp, sl)
    }

    /// Fill or refund an order (anyone). The executor receives the execution fee.
    pub fn execute_open(env: Env, executor: Address, order_id: u64) -> Result<OpenResult, Error> {
        storage::bump_instance(&env);
        orders::execute_open(&env, executor, order_id)
    }

    /// Refund an expired order whose fill round is unavailable (trader only).
    pub fn cancel_order(env: Env, order_id: u64) -> Result<(), Error> {
        storage::bump_instance(&env);
        orders::cancel_order(&env, order_id)
    }

    /// Request closing a position at the next oracle round. `acceptable_price` 0 = no limit.
    pub fn request_close(env: Env, position_id: u64, acceptable_price: i128) -> Result<(), Error> {
        storage::bump_instance(&env);
        position::request_close(&env, position_id, acceptable_price)
    }

    /// Fill a close request (anyone). The executor receives the execution fee.
    pub fn execute_close(env: Env, executor: Address, position_id: u64) -> Result<CloseResult, Error> {
        storage::bump_instance(&env);
        position::execute_close(&env, executor, position_id)
    }

    /// Withdraw an expired close request whose fill round is unavailable (trader only).
    pub fn cancel_close(env: Env, position_id: u64) -> Result<(), Error> {
        storage::bump_instance(&env);
        position::cancel_close(&env, position_id)
    }

    /// Liquidate an under-margined position (anyone); returns the liquidator's reward.
    pub fn liquidate(env: Env, liquidator: Address, position_id: u64) -> Result<i128, Error> {
        storage::bump_instance(&env);
        liquidation::liquidate(&env, liquidator, position_id)
    }

    /// Set or clear take-profit / stop-loss prices (trader only, 0 = unset).
    pub fn set_triggers(env: Env, position_id: u64, tp: i128, sl: i128) -> Result<(), Error> {
        storage::bump_instance(&env);
        liquidation::set_triggers(&env, position_id, tp, sl)
    }

    /// Close a position whose TP or SL was crossed (anyone); returns the trader's payout.
    pub fn execute_trigger(env: Env, executor: Address, position_id: u64) -> Result<i128, Error> {
        storage::bump_instance(&env);
        liquidation::execute_trigger(&env, executor, position_id)
    }

    /// Equity, fees and maintenance margin of a position at the latest oracle price.
    pub fn health(env: Env, position_id: u64) -> Result<Health, Error> {
        liquidation::health(&env, position_id)
    }

    pub fn order(env: Env, order_id: u64) -> Result<Order, Error> {
        storage::order(&env, order_id)
    }

    pub fn position(env: Env, position_id: u64) -> Result<Position, Error> {
        storage::position(&env, position_id)
    }

    /// Send accrued protocol fees to the fee recipient (fee recipient signs).
    pub fn claim_protocol_fees(env: Env) -> Result<i128, Error> {
        storage::bump_instance(&env);
        let cfg = storage::config(&env);
        cfg.fee_recipient.require_auth();
        let mut b = storage::balances(&env);
        let amount = b.protocol_fees;
        b.protocol_fees = 0;
        storage::set_balances(&env, &b);
        orders::pay(&env, &cfg.fee_recipient, amount);
        events::FeesClaimed { recipient: cfg.fee_recipient, amount }.publish(&env);
        Ok(amount)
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

    /// Market state with borrow and funding indices accrued to now.
    pub fn market_state(env: Env, market: Symbol) -> Result<MarketState, Error> {
        let m = market::get(&env, &market)?;
        position::accrued_state(&env, &market, &m)
    }

    /// Borrow and funding fees a position owes right now.
    pub fn position_fees(env: Env, position_id: u64) -> Result<PositionFees, Error> {
        let p = storage::position(&env, position_id)?;
        let m = market::get(&env, &p.market)?;
        fees::owed(&p, &position::accrued_state(&env, &p.market, &m)?)
    }
}

#[cfg(test)]
mod test;
