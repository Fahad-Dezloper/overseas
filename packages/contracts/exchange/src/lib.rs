//! OrbitFX exchange: a USDC liquidity vault that is the counterparty to leveraged FX and gold
//! perpetual positions priced by Reflector through the oracle adapter.
//!
//! Module map:
//! - `vault`: LP deposits, cooldown withdrawals, NAV and share math
//! - `storage`: storage layout and accessors
//! - `math`: checked arithmetic and aggregate PnL
//! - `oracle`: oracle adapter client
//! - `events`, `errors`
#![no_std]

mod errors;
mod events;
mod math;
mod oracle;
mod storage;
mod vault;

pub use errors::Error;
pub use oracle::Quote;
pub use storage::{Balances, Config, MarketState, PendingWithdrawal, Side};
pub use vault::VaultInfo;

use soroban_sdk::{contract, contractimpl, Address, Env};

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
    pub fn pending_withdrawal(env: Env, owner: Address) -> soroban_sdk::Vec<PendingWithdrawal> {
        let mut v = soroban_sdk::Vec::new(&env);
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
}

#[cfg(test)]
mod test;
