//! Liquidity vault: LPs deposit USDC for shares and take the other side of every trade.
//!
//! Share price = NAV / shares, where NAV = vault assets − unrealised trader PnL (traders' profit is
//! the vault's liability, traders' loss its asset). A virtual offset of shares and assets makes the
//! first-depositor (share inflation) attack unprofitable; vault assets are tracked internally, so
//! tokens sent to the contract directly never change the share price.
use fx_math::Round;
use soroban_sdk::{contracttype, token, Address, Env};

use crate::errors::Error;
use crate::events;
use crate::math::{add, mul_div, side_liability, sub};
use crate::oracle::AdapterClient;
use crate::storage::{self, PendingWithdrawal};

pub const VIRTUAL_SHARES: i128 = 1_000_000;
pub const VIRTUAL_ASSETS: i128 = 1;
/// 1 USDC. Dust deposits only add rounding noise.
pub const MIN_DEPOSIT: i128 = 10_000_000;

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultInfo {
    pub assets: i128,
    pub total_shares: i128,
    pub nav: i128,
    pub reserved: i128,
    /// Unrealised PnL of all traders as counted in NAV (positive: traders are up).
    pub trader_pnl: i128,
}

pub fn shares_for_deposit(amount: i128, total_shares: i128, nav: i128) -> Result<i128, Error> {
    mul_div(amount, add(total_shares, VIRTUAL_SHARES)?, add(nav, VIRTUAL_ASSETS)?, Round::Down)
}

pub fn assets_for_shares(shares: i128, total_shares: i128, nav: i128) -> Result<i128, Error> {
    mul_div(shares, add(nav, VIRTUAL_ASSETS)?, add(total_shares, VIRTUAL_SHARES)?, Round::Down)
}

/// Net unrealised PnL of all open positions, valued at the latest oracle price (or at the last fill
/// price while a market is closed).
pub fn trader_pnl(env: &Env) -> Result<i128, Error> {
    let adapter = AdapterClient::new(env, &storage::config(env).adapter);
    let mut total = 0i128;
    for market in storage::markets(env).iter() {
        let st = storage::market_state(env, &market);
        if st.long.size == 0 && st.short.size == 0 {
            continue;
        }
        let price = if adapter.is_open(&market) { adapter.quote(&market).price } else { st.last_price };
        total = add(total, side_liability(&st.long, price, true)?)?;
        total = add(total, side_liability(&st.short, price, false)?)?;
    }
    Ok(total)
}

pub fn info(env: &Env) -> Result<VaultInfo, Error> {
    let b = storage::balances(env);
    let pnl = trader_pnl(env)?;
    Ok(VaultInfo {
        assets: b.vault_assets,
        total_shares: b.total_shares,
        nav: sub(b.vault_assets, pnl)?,
        reserved: b.reserved,
        trader_pnl: pnl,
    })
}

pub fn deposit(env: &Env, from: Address, amount: i128) -> Result<i128, Error> {
    from.require_auth();
    storage::require_not_paused(env)?;
    if amount < MIN_DEPOSIT {
        return Err(Error::InvalidAmount);
    }
    let nav = info(env)?.nav;
    if nav < 0 {
        return Err(Error::VaultInsolvent);
    }
    let mut b = storage::balances(env);
    let shares = shares_for_deposit(amount, b.total_shares, nav)?;
    if shares <= 0 {
        return Err(Error::InvalidAmount);
    }
    let cfg = storage::config(env);
    token::TokenClient::new(env, &cfg.usdc).transfer(&from, env.current_contract_address(), &amount);

    b.vault_assets = add(b.vault_assets, amount)?;
    b.total_shares = add(b.total_shares, shares)?;
    storage::set_balances(env, &b);
    storage::set_shares(env, &from, add(storage::shares(env, &from), shares)?);
    events::Deposit { owner: from, amount, shares }.publish(env);
    Ok(shares)
}

/// Lock shares for withdrawal. Adding to an existing request restarts its cooldown.
pub fn request_withdraw(env: &Env, owner: Address, shares: i128) -> Result<u64, Error> {
    owner.require_auth();
    if shares <= 0 {
        return Err(Error::InvalidAmount);
    }
    let held = storage::shares(env, &owner);
    if shares > held {
        return Err(Error::InsufficientShares);
    }
    let cfg = storage::config(env);
    let queued = storage::withdrawal(env, &owner).map(|w| w.shares).unwrap_or(0);
    let unlock_at = env.ledger().timestamp().saturating_add(cfg.withdraw_cooldown);
    storage::set_shares(env, &owner, sub(held, shares)?);
    storage::set_withdrawal(env, &owner, Some(PendingWithdrawal { shares: add(queued, shares)?, unlock_at }));
    events::WithdrawRequested { owner, shares, unlock_at }.publish(env);
    Ok(unlock_at)
}

pub fn cancel_withdraw(env: &Env, owner: Address) -> Result<i128, Error> {
    owner.require_auth();
    let w = storage::withdrawal(env, &owner).ok_or(Error::NoPendingWithdrawal)?;
    storage::set_withdrawal(env, &owner, None);
    storage::set_shares(env, &owner, add(storage::shares(env, &owner), w.shares)?);
    events::WithdrawCancelled { owner, shares: w.shares }.publish(env);
    Ok(w.shares)
}

/// Burn the queued shares for USDC at the current NAV. Fails if the payout would leave the vault
/// unable to cover the maximum payout of open positions.
pub fn withdraw(env: &Env, owner: Address) -> Result<i128, Error> {
    owner.require_auth();
    let w = storage::withdrawal(env, &owner).ok_or(Error::NoPendingWithdrawal)?;
    if env.ledger().timestamp() < w.unlock_at {
        return Err(Error::CooldownActive);
    }
    let nav = info(env)?.nav;
    if nav <= 0 {
        return Err(Error::VaultInsolvent);
    }
    let mut b = storage::balances(env);
    let amount = assets_for_shares(w.shares, b.total_shares, nav)?.min(b.vault_assets);
    if sub(b.vault_assets, amount)? < b.reserved {
        return Err(Error::InsufficientLiquidity);
    }
    b.vault_assets = sub(b.vault_assets, amount)?;
    b.total_shares = sub(b.total_shares, w.shares)?;
    storage::set_balances(env, &b);
    storage::set_withdrawal(env, &owner, None);

    let cfg = storage::config(env);
    token::TokenClient::new(env, &cfg.usdc).transfer(&env.current_contract_address(), &owner, &amount);
    events::Withdraw { owner, amount, shares: w.shares }.publish(env);
    Ok(amount)
}
