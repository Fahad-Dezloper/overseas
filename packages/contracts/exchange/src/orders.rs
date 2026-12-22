//! Two-step position opening.
//!
//! `request_open` escrows the collateral and records the time. `execute_open` (permissionless)
//! fills at the first oracle round published after that time, so nobody — trader or executor —
//! knows the fill price when the order is placed. If the order can no longer be filled safely
//! (slippage, market closed, paused, limits) it is refunded instead of reverting forever.
use fx_math::{Round, PRICE_SCALE};
use soroban_sdk::{contracttype, token, Address, Env, Symbol};

use crate::errors::Error;
use crate::events;
use crate::fees;
use crate::market::{self, MarketConfig};
use crate::math::{add, bps, mul_div, sub};
use crate::oracle::AdapterClient;
use crate::position;
use crate::storage::{self, Order, Position};

/// Why an order was refunded (`OrderCancelled.reason`, `OpenResult::Refunded`).
pub mod reason {
    pub const SLIPPAGE: u32 = 1;
    pub const MARKET_CLOSED: u32 = 2;
    pub const PAUSED: u32 = 3;
    pub const LIMITS: u32 = 4;
    pub const CANCELLED: u32 = 5;
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OpenResult {
    Opened(u64),
    Refunded(u32),
}

pub fn request_open(
    env: &Env,
    trader: Address,
    market_id: Symbol,
    is_long: bool,
    collateral: i128,
    size: i128,
    acceptable_price: i128,
    tp: i128,
    sl: i128,
) -> Result<u64, Error> {
    trader.require_auth();
    storage::require_not_paused(env)?;
    let m = market::get(env, &market_id)?;
    if !m.enabled {
        return Err(Error::MarketDisabled);
    }
    if size <= 0 || collateral <= 0 || acceptable_price <= 0 || tp < 0 || sl < 0 {
        return Err(Error::InvalidAmount);
    }
    // Same checks the fill will apply, so obviously bad orders fail early.
    check_limits(env, &m, &market_id, is_long, net_collateral(&m, collateral, size)?, size)?;

    let cfg = storage::config(env);
    let trigger_fee = if tp > 0 || sl > 0 { cfg.exec_fee } else { 0 };
    let escrow = add(add(collateral, cfg.exec_fee)?, trigger_fee)?;
    pull(env, &trader, escrow);
    let mut b = storage::balances(env);
    b.escrow = add(b.escrow, escrow)?;
    storage::set_balances(env, &b);

    let id = storage::next_id(env);
    let created_at = env.ledger().timestamp();
    let order = Order {
        id,
        trader: trader.clone(),
        market: market_id.clone(),
        is_long,
        collateral,
        size,
        acceptable_price,
        tp,
        sl,
        exec_fee: cfg.exec_fee,
        trigger_fee,
        created_at,
    };
    storage::set_order(env, &order);
    events::OrderCreated { trader, market: market_id, order_id: id, is_long, collateral, size, acceptable_price, created_at }.publish(env);
    Ok(id)
}

pub fn execute_open(env: &Env, executor: Address, order_id: u64) -> Result<OpenResult, Error> {
    let order = storage::order(env, order_id)?;
    let m = market::get(env, &order.market)?;
    if storage::paused(env) || !m.enabled {
        return refund(env, &order, &executor, reason::PAUSED);
    }
    let adapter = AdapterClient::new(env, &storage::config(env).adapter);
    if !adapter.is_open(&order.market) {
        return refund(env, &order, &executor, reason::MARKET_CLOSED);
    }
    // Reverts (and can be retried) until the next round exists and passes the adapter's checks.
    let quote = adapter.quote_after(&order.market, &order.created_at);
    let price = quote.price;
    let slipped = if order.is_long { price > order.acceptable_price } else { price < order.acceptable_price };
    if slipped {
        return refund(env, &order, &executor, reason::SLIPPAGE);
    }
    let open_fee = bps(order.size, m.open_fee_bps, Round::Up)?;
    let collateral = sub(order.collateral, open_fee)?;
    if check_limits(env, &m, &order.market, order.is_long, collateral, order.size).is_err() {
        return refund(env, &order, &executor, reason::LIMITS);
    }

    let max_profit = bps(collateral, m.max_profit_bps, Round::Down)?;
    let mut st = position::accrued_state(env, &order.market, &m)?;
    let pos = Position {
        id: storage::next_id(env),
        trader: order.trader.clone(),
        market: order.market.clone(),
        is_long: order.is_long,
        size: order.size,
        collateral,
        entry_price: price,
        units: mul_div(order.size, PRICE_SCALE, price, Round::Down)?,
        max_profit,
        borrow_index: st.borrow_index,
        funding_index: st.funding_index,
        opened_at: env.ledger().timestamp(),
        tp: order.tp,
        sl: order.sl,
        trigger_set_at: order.created_at,
        close_at: 0,
        close_acceptable: 0,
        close_exec_fee: 0,
        trigger_fee: order.trigger_fee,
    };
    position::add_to_side(&mut st, &pos)?;
    st.last_price = price;
    storage::set_market_state(env, &order.market, &st);

    let cfg = storage::config(env);
    let (vault_fee, protocol_fee) = fees::split(open_fee, cfg.protocol_fee_bps)?;
    let mut b = storage::balances(env);
    // The trigger fee (if any) stays in escrow with the position.
    b.escrow = sub(b.escrow, add(order.collateral, order.exec_fee)?)?;
    b.collateral = add(b.collateral, collateral)?;
    b.vault_assets = add(b.vault_assets, vault_fee)?;
    b.protocol_fees = add(b.protocol_fees, protocol_fee)?;
    b.reserved = add(b.reserved, max_profit)?;
    storage::set_balances(env, &b);

    storage::remove_order(env, order_id);
    storage::set_position(env, &pos);
    pay(env, &executor, order.exec_fee);
    events::PositionOpened {
        trader: pos.trader.clone(),
        market: pos.market.clone(),
        position_id: pos.id,
        order_id,
        is_long: pos.is_long,
        size: pos.size,
        collateral,
        entry_price: price,
        open_fee,
        oracle_ts: quote.timestamp,
    }
    .publish(env);
    Ok(OpenResult::Opened(pos.id))
}

/// Trader cancels an order that keepers did not execute in time. Only possible after the expiry
/// and only while the fill round is unavailable, so a trader cannot see the fill price and then
/// back out of an unfavourable fill.
pub fn cancel_order(env: &Env, order_id: u64) -> Result<(), Error> {
    let order = storage::order(env, order_id)?;
    order.trader.require_auth();
    let cfg = storage::config(env);
    if env.ledger().timestamp() < order.created_at.saturating_add(cfg.order_expiry) {
        return Err(Error::NotExpired);
    }
    let adapter = AdapterClient::new(env, &cfg.adapter);
    let executable = !storage::paused(env) && adapter.try_quote_after(&order.market, &order.created_at).is_ok();
    if executable {
        return Err(Error::StillExecutable);
    }
    let trader = order.trader.clone();
    refund(env, &order, &trader, reason::CANCELLED)?;
    Ok(())
}

fn net_collateral(m: &MarketConfig, collateral: i128, size: i128) -> Result<i128, Error> {
    sub(collateral, bps(size, m.open_fee_bps, Round::Up)?)
}

/// Leverage, minimum collateral, open-interest caps and vault capacity for a new position.
fn check_limits(env: &Env, m: &MarketConfig, market_id: &Symbol, is_long: bool, collateral: i128, size: i128) -> Result<(), Error> {
    if collateral < m.min_collateral {
        return Err(Error::CollateralTooLow);
    }
    if size > mul_div(collateral, m.max_leverage as i128, 1, Round::Down)? {
        return Err(Error::LeverageTooHigh);
    }
    let st = storage::market_state(env, market_id);
    let (oi, cap) = if is_long { (st.long.size, m.max_oi_long) } else { (st.short.size, m.max_oi_short) };
    if add(oi, size)? > cap {
        return Err(Error::OpenInterestCap);
    }
    let b = storage::balances(env);
    let max_profit = bps(collateral, m.max_profit_bps, Round::Down)?;
    if add(b.reserved, max_profit)? > b.vault_assets {
        return Err(Error::InsufficientLiquidity);
    }
    Ok(())
}

fn refund(env: &Env, order: &Order, executor: &Address, why: u32) -> Result<OpenResult, Error> {
    let mut b = storage::balances(env);
    b.escrow = sub(b.escrow, add(add(order.collateral, order.exec_fee)?, order.trigger_fee)?)?;
    storage::set_balances(env, &b);
    storage::remove_order(env, order.id);
    pay(env, &order.trader, add(order.collateral, order.trigger_fee)?);
    pay(env, executor, order.exec_fee);
    events::OrderCancelled { trader: order.trader.clone(), order_id: order.id, reason: why }.publish(env);
    Ok(OpenResult::Refunded(why))
}

/// Move USDC from `from` (who has authorised the call) into the contract.
pub fn pull(env: &Env, from: &Address, amount: i128) {
    if amount > 0 {
        let usdc = storage::config(env).usdc;
        token::TokenClient::new(env, &usdc).transfer(from, env.current_contract_address(), &amount);
    }
}

/// Move USDC from the contract to `to`.
pub fn pay(env: &Env, to: &Address, amount: i128) {
    if amount > 0 {
        let usdc = storage::config(env).usdc;
        token::TokenClient::new(env, &usdc).transfer(&env.current_contract_address(), to, &amount);
    }
}
