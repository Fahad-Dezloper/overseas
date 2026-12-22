//! Storage layout and typed accessors.
//!
//! Instance storage holds small, always-needed state (config, balances, counters, market list).
//! Persistent storage holds per-user and per-market entries. Every entry point bumps the instance
//! TTL, and every persistent entry is bumped when it is read or written.
use soroban_sdk::{contracttype, Address, Env, Symbol, Vec};

use crate::errors::Error;

const DAY_IN_LEDGERS: u32 = 17_280;
pub const TTL_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
pub const TTL_EXTEND: u32 = 30 * DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    pub admin: Address,
    /// SEP-41 token used for margin, PnL and vault deposits (USDC, 7 decimals).
    pub usdc: Address,
    /// OrbitFX oracle adapter.
    pub adapter: Address,
    /// Receives the protocol share of trading fees.
    pub fee_recipient: Address,
    /// Share of open/close fees that goes to the protocol instead of the vault.
    pub protocol_fee_bps: u32,
    /// Fixed fee paid by the trader at request time to whoever executes the request.
    pub exec_fee: i128,
    /// Seconds between `request_withdraw` and `withdraw`.
    pub withdraw_cooldown: u64,
    /// Seconds after which an unexecuted request may be cancelled.
    pub order_expiry: u64,
}

/// Every USDC unit held by the contract belongs to exactly one of these buckets:
/// `token.balance(contract) == vault_assets + collateral + escrow + protocol_fees`.
#[contracttype]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Balances {
    /// USDC owned by liquidity providers (before unrealised trader PnL).
    pub vault_assets: i128,
    /// LP shares outstanding, including shares queued for withdrawal.
    pub total_shares: i128,
    /// Margin backing open positions.
    pub collateral: i128,
    /// Collateral and execution fees of requests that have not been executed yet.
    pub escrow: i128,
    /// Protocol fees not yet claimed by the fee recipient.
    pub protocol_fees: i128,
    /// Sum of the maximum payouts of all open positions; vault assets never drop below it.
    pub reserved: i128,
}

/// Aggregate of all open positions on one side of a market.
#[contracttype]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Side {
    /// Total notional (USDC).
    pub size: i128,
    /// Sum of size_i * PRICE_SCALE / entry_i. Side PnL at price p is units * p / PRICE_SCALE - size.
    pub units: i128,
    /// Total collateral of the side's positions.
    pub collateral: i128,
    /// Total capped profit the side can ever be paid.
    pub max_profit: i128,
}

#[contracttype]
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct MarketState {
    pub long: Side,
    pub short: Side,
    /// Cumulative borrow fee per unit of size, RATE_SCALE.
    pub borrow_index: i128,
    /// Cumulative funding per unit of size paid by longs (negative: paid by shorts), RATE_SCALE.
    pub funding_index: i128,
    pub last_accrual: u64,
    /// Last price used by a fill, close or liquidation. Values open positions while the market is
    /// closed (weekend), when the oracle price does not move.
    pub last_price: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PendingWithdrawal {
    pub shares: i128,
    pub unlock_at: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Config,
    Balances,
    Paused,
    Markets,
    Shares(Address),
    Withdrawal(Address),
    MarketState(Symbol),
}

pub fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

pub fn get_persistent<V: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key) -> Option<V> {
    let s = env.storage().persistent();
    let v = s.get::<Key, V>(key);
    if v.is_some() {
        s.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
    }
    v
}

pub fn set_persistent<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &Key, value: &V) {
    let s = env.storage().persistent();
    s.set(key, value);
    s.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

pub fn remove_persistent(env: &Env, key: &Key) {
    env.storage().persistent().remove(key);
}

pub fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

pub fn set_config(env: &Env, cfg: &Config) {
    env.storage().instance().set(&Key::Config, cfg);
}

pub fn balances(env: &Env) -> Balances {
    env.storage().instance().get(&Key::Balances).unwrap_or_default()
}

pub fn set_balances(env: &Env, b: &Balances) {
    env.storage().instance().set(&Key::Balances, b);
}

pub fn paused(env: &Env) -> bool {
    env.storage().instance().get(&Key::Paused).unwrap_or(false)
}

#[allow(dead_code)] // used from Phase 1.4
pub fn set_paused(env: &Env, paused: bool) {
    env.storage().instance().set(&Key::Paused, &paused);
}

pub fn require_not_paused(env: &Env) -> Result<(), Error> {
    if paused(env) {
        return Err(Error::Paused);
    }
    Ok(())
}

pub fn markets(env: &Env) -> Vec<Symbol> {
    env.storage().instance().get(&Key::Markets).unwrap_or(Vec::new(env))
}

#[allow(dead_code)] // used from Phase 1.4
pub fn set_markets(env: &Env, list: &Vec<Symbol>) {
    env.storage().instance().set(&Key::Markets, list);
}

pub fn shares(env: &Env, owner: &Address) -> i128 {
    get_persistent(env, &Key::Shares(owner.clone())).unwrap_or(0)
}

pub fn set_shares(env: &Env, owner: &Address, amount: i128) {
    let key = Key::Shares(owner.clone());
    if amount == 0 {
        remove_persistent(env, &key);
    } else {
        set_persistent(env, &key, &amount);
    }
}

pub fn withdrawal(env: &Env, owner: &Address) -> Option<PendingWithdrawal> {
    get_persistent(env, &Key::Withdrawal(owner.clone()))
}

pub fn set_withdrawal(env: &Env, owner: &Address, w: Option<PendingWithdrawal>) {
    let key = Key::Withdrawal(owner.clone());
    match w {
        Some(w) => set_persistent(env, &key, &w),
        None => remove_persistent(env, &key),
    }
}

pub fn market_state(env: &Env, market: &Symbol) -> MarketState {
    get_persistent(env, &Key::MarketState(market.clone())).unwrap_or_default()
}

#[allow(dead_code)] // used from Phase 1.4
pub fn set_market_state(env: &Env, market: &Symbol, s: &MarketState) {
    set_persistent(env, &Key::MarketState(market.clone()), s);
}
