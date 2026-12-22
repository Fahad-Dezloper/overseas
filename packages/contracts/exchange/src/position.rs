//! Open positions: two-step closing and settlement against the vault.
use fx_math::Round;
use soroban_sdk::{contracttype, Address, Env, Symbol};

use crate::errors::Error;
use crate::events;
use crate::fees;
use crate::market::{self, MarketConfig};
use crate::math::{add, bps, sub};
use crate::oracle::AdapterClient;
use crate::orders::{pay, pull, reason};
use crate::storage::{self, MarketState, Position, Side};

/// How a position ended (`PositionClosed.kind`).
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum CloseKind {
    Close = 0,
    TakeProfit = 1,
    StopLoss = 2,
    Liquidation = 3,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CloseResult {
    /// USDC paid to the trader.
    Closed(i128),
    /// Close request dropped; the position stays open.
    Cancelled(u32),
}

/// Market state with borrow and funding indices accrued to the current ledger time.
pub fn accrued_state(env: &Env, market_id: &Symbol, m: &MarketConfig) -> Result<MarketState, Error> {
    let mut st = storage::market_state(env, market_id);
    fees::accrue(&mut st, m, env.ledger().timestamp())?;
    Ok(st)
}

fn side_mut(st: &mut MarketState, is_long: bool) -> &mut Side {
    if is_long {
        &mut st.long
    } else {
        &mut st.short
    }
}

pub fn add_to_side(st: &mut MarketState, p: &Position) -> Result<(), Error> {
    let s = side_mut(st, p.is_long);
    s.size = add(s.size, p.size)?;
    s.units = add(s.units, p.units)?;
    s.collateral = add(s.collateral, p.collateral)?;
    s.max_profit = add(s.max_profit, p.max_profit)?;
    Ok(())
}

pub fn remove_from_side(st: &mut MarketState, p: &Position) -> Result<(), Error> {
    let s = side_mut(st, p.is_long);
    s.size = sub(s.size, p.size)?;
    s.units = sub(s.units, p.units)?;
    s.collateral = sub(s.collateral, p.collateral)?;
    s.max_profit = sub(s.max_profit, p.max_profit)?;
    Ok(())
}

pub fn request_close(env: &Env, position_id: u64, acceptable_price: i128) -> Result<(), Error> {
    let mut p = storage::position(env, position_id)?;
    p.trader.require_auth();
    if p.close_at != 0 {
        return Err(Error::CloseAlreadyRequested);
    }
    if acceptable_price < 0 {
        return Err(Error::InvalidAmount);
    }
    let cfg = storage::config(env);
    pull(env, &p.trader, cfg.exec_fee);
    let mut b = storage::balances(env);
    b.escrow = add(b.escrow, cfg.exec_fee)?;
    storage::set_balances(env, &b);

    p.close_at = env.ledger().timestamp();
    p.close_acceptable = acceptable_price;
    p.close_exec_fee = cfg.exec_fee;
    storage::set_position(env, &p);
    events::CloseRequested { trader: p.trader, position_id, acceptable_price, requested_at: p.close_at }.publish(env);
    Ok(())
}

/// Fill a close request at the first oracle round after it was made (permissionless).
pub fn execute_close(env: &Env, executor: Address, position_id: u64) -> Result<CloseResult, Error> {
    let p = storage::position(env, position_id)?;
    if p.close_at == 0 {
        return Err(Error::NoCloseRequested);
    }
    let adapter = AdapterClient::new(env, &storage::config(env).adapter);
    if !adapter.is_open(&p.market) {
        return drop_close_request(env, p, &executor, reason::MARKET_CLOSED);
    }
    let quote = adapter.quote_after(&p.market, &p.close_at);
    // Closing a long sells: it fills at or above the limit. Closing a short buys: at or below.
    let slipped = if p.is_long { quote.price < p.close_acceptable } else { quote.price > p.close_acceptable };
    if p.close_acceptable > 0 && slipped {
        return drop_close_request(env, p, &executor, reason::SLIPPAGE);
    }
    let payout = settle(env, &p, quote.price, quote.timestamp, CloseKind::Close, &executor)?;
    Ok(CloseResult::Closed(payout))
}

/// Trader withdraws a close request that keepers did not execute in time. Same rule as
/// `cancel_order`: only after the expiry and only while the fill round is unavailable.
pub fn cancel_close(env: &Env, position_id: u64) -> Result<(), Error> {
    let p = storage::position(env, position_id)?;
    p.trader.require_auth();
    if p.close_at == 0 {
        return Err(Error::NoCloseRequested);
    }
    let cfg = storage::config(env);
    if env.ledger().timestamp() < p.close_at.saturating_add(cfg.order_expiry) {
        return Err(Error::NotExpired);
    }
    if AdapterClient::new(env, &cfg.adapter).try_quote_after(&p.market, &p.close_at).is_ok() {
        return Err(Error::StillExecutable);
    }
    let trader = p.trader.clone();
    drop_close_request(env, p, &trader, reason::CANCELLED)?;
    Ok(())
}

fn drop_close_request(env: &Env, mut p: Position, fee_to: &Address, why: u32) -> Result<CloseResult, Error> {
    release_escrow(env, p.close_exec_fee)?;
    pay(env, fee_to, p.close_exec_fee);
    p.close_at = 0;
    p.close_acceptable = 0;
    p.close_exec_fee = 0;
    storage::set_position(env, &p);
    events::CloseCancelled { trader: p.trader, position_id: p.id, reason: why }.publish(env);
    Ok(CloseResult::Cancelled(why))
}

pub fn release_escrow(env: &Env, amount: i128) -> Result<(), Error> {
    let mut b = storage::balances(env);
    b.escrow = sub(b.escrow, amount)?;
    storage::set_balances(env, &b);
    Ok(())
}

/// Close `p` at `price`: realise PnL minus fees against the vault and pay the trader.
/// Profit is capped at the position's `max_profit`, which the vault keeps reserved, so the vault
/// can always pay. Escrowed execution fees go to `executor` for the action that closed the
/// position and back to the trader otherwise. Returns the trader's payout.
pub fn settle(env: &Env, p: &Position, price: i128, oracle_ts: u64, kind: CloseKind, executor: &Address) -> Result<i128, Error> {
    let m = market::get(env, &p.market)?;
    let cfg = storage::config(env);
    let st = accrued_state(env, &p.market, &m)?;

    let pnl = fx_math::pnl(p.size, p.entry_price, price, p.is_long).ok_or(Error::Overflow)?;
    let close_fee = bps(p.size, m.close_fee_bps, Round::Up)?;
    let owed = fees::owed(p, &st)?;
    let total_fees = add(add(close_fee, owed.borrow)?, owed.funding)?;
    let gross = sub(add(p.collateral, pnl)?, total_fees)?;
    let cap = add(p.collateral, p.max_profit)?;
    let payout = gross.clamp(0, cap);
    // The protocol takes its share only of fees actually collected, and never when the profit cap
    // binds, so the vault's outflow stays within the reserved max profit.
    let collected = close_fee.min(add(p.collateral, pnl)?.max(0));
    let protocol_fee = if payout == cap { 0 } else { fees::split(collected, cfg.protocol_fee_bps)?.1 };

    close_out(env, p, st, price)?;
    let mut b = storage::balances(env);
    b.vault_assets = sub(add(b.vault_assets, p.collateral)?, add(payout, protocol_fee)?)?;
    b.protocol_fees = add(b.protocol_fees, protocol_fee)?;
    storage::set_balances(env, &b);

    pay(env, &p.trader, payout);
    release_fees(env, p, kind, executor)?;
    events::PositionClosed {
        trader: p.trader.clone(),
        market: p.market.clone(),
        position_id: p.id,
        kind: kind as u32,
        exit_price: price,
        pnl,
        fees: total_fees,
        payout,
        oracle_ts,
    }
    .publish(env);
    Ok(payout)
}

/// Remove a position from its market side and from the collateral and reserve totals.
/// The caller credits the vault and pays out the collateral.
pub fn close_out(env: &Env, p: &Position, mut st: MarketState, price: i128) -> Result<(), Error> {
    remove_from_side(&mut st, p)?;
    st.last_price = price;
    storage::set_market_state(env, &p.market, &st);
    let mut b = storage::balances(env);
    b.collateral = sub(b.collateral, p.collateral)?;
    b.reserved = sub(b.reserved, p.max_profit)?;
    storage::set_balances(env, &b);
    storage::remove_position(env, p.id);
    Ok(())
}

/// Release a closed position's escrowed execution fees: the close fee to the executor of a close,
/// the trigger fee to the executor of a TP/SL; anything else back to the trader.
pub fn release_fees(env: &Env, p: &Position, kind: CloseKind, executor: &Address) -> Result<(), Error> {
    release_escrow(env, add(p.close_exec_fee, p.trigger_fee)?)?;
    let (to_executor, to_trader) = match kind {
        CloseKind::Close => (p.close_exec_fee, p.trigger_fee),
        CloseKind::TakeProfit | CloseKind::StopLoss => (p.trigger_fee, p.close_exec_fee),
        CloseKind::Liquidation => (0, add(p.close_exec_fee, p.trigger_fee)?),
    };
    pay(env, executor, to_executor);
    pay(env, &p.trader, to_trader);
    Ok(())
}
