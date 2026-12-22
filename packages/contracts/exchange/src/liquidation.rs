//! Liquidations and take-profit / stop-loss triggers. Both are permissionless and use the latest
//! oracle price, which no caller can choose.
use fx_math::Round;
use soroban_sdk::{contracttype, Address, Env};

use crate::errors::Error;
use crate::events;
use crate::fees;
use crate::market;
use crate::math::{add, bps, sub};
use crate::oracle::AdapterClient;
use crate::orders::{pay, pull};
use crate::position::{self, CloseKind};
use crate::storage::{self, Position};

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Health {
    /// Latest oracle price used for the check.
    pub price: i128,
    pub pnl: i128,
    pub borrow_fee: i128,
    pub funding_fee: i128,
    /// collateral + pnl − borrow − funding.
    pub equity: i128,
    /// size × maintenance margin.
    pub maintenance: i128,
    pub liquidatable: bool,
}

pub fn health(env: &Env, position_id: u64) -> Result<Health, Error> {
    let p = storage::position(env, position_id)?;
    let price = AdapterClient::new(env, &storage::config(env).adapter).quote(&p.market).price;
    health_at(env, &p, price)
}

fn health_at(env: &Env, p: &Position, price: i128) -> Result<Health, Error> {
    let m = market::get(env, &p.market)?;
    let st = position::accrued_state(env, &p.market, &m)?;
    let pnl = fx_math::pnl(p.size, p.entry_price, price, p.is_long).ok_or(Error::Overflow)?;
    let owed = fees::owed(p, &st)?;
    let equity = sub(sub(add(p.collateral, pnl)?, owed.borrow)?, owed.funding)?;
    let maintenance = bps(p.size, m.maintenance_margin_bps, Round::Up)?;
    Ok(Health { price, pnl, borrow_fee: owed.borrow, funding_fee: owed.funding, equity, maintenance, liquidatable: equity < maintenance })
}

/// Liquidate a position whose equity is below maintenance margin. The liquidator receives the
/// liquidation fee out of the collateral; the rest of the collateral goes to the vault.
pub fn liquidate(env: &Env, liquidator: Address, position_id: u64) -> Result<i128, Error> {
    let p = storage::position(env, position_id)?;
    let quote = AdapterClient::new(env, &storage::config(env).adapter).quote(&p.market);
    let h = health_at(env, &p, quote.price)?;
    if !h.liquidatable {
        return Err(Error::NotLiquidatable);
    }
    let m = market::get(env, &p.market)?;
    let reward = bps(p.size, m.liquidation_fee_bps, Round::Down)?.min(p.collateral);

    let st = position::accrued_state(env, &p.market, &m)?;
    position::close_out(env, &p, st, quote.price)?;
    let mut b = storage::balances(env);
    b.vault_assets = add(b.vault_assets, sub(p.collateral, reward)?)?;
    storage::set_balances(env, &b);

    pay(env, &liquidator, reward);
    position::release_fees(env, &p, CloseKind::Liquidation, &liquidator)?;
    events::Liquidated { liquidator, position_id, reward, equity: h.equity }.publish(env);
    events::PositionClosed {
        trader: p.trader.clone(),
        market: p.market.clone(),
        position_id,
        kind: CloseKind::Liquidation as u32,
        exit_price: quote.price,
        pnl: h.pnl,
        fees: add(h.borrow_fee, h.funding_fee)?,
        payout: 0,
        oracle_ts: quote.timestamp,
    }
    .publish(env);
    Ok(reward)
}

/// Set or clear take-profit / stop-loss (0 = unset). Only oracle rounds published after this call
/// can trigger them. The first trigger escrows one execution fee; clearing both refunds it.
pub fn set_triggers(env: &Env, position_id: u64, tp: i128, sl: i128) -> Result<(), Error> {
    let mut p = storage::position(env, position_id)?;
    p.trader.require_auth();
    if tp < 0 || sl < 0 {
        return Err(Error::InvalidAmount);
    }
    let wants_fee = tp > 0 || sl > 0;
    if wants_fee && p.trigger_fee == 0 {
        let fee = storage::config(env).exec_fee;
        pull(env, &p.trader, fee);
        let mut b = storage::balances(env);
        b.escrow = add(b.escrow, fee)?;
        storage::set_balances(env, &b);
        p.trigger_fee = fee;
    } else if !wants_fee && p.trigger_fee > 0 {
        position::release_escrow(env, p.trigger_fee)?;
        pay(env, &p.trader, p.trigger_fee);
        p.trigger_fee = 0;
    }
    p.tp = tp;
    p.sl = sl;
    p.trigger_set_at = env.ledger().timestamp();
    storage::set_position(env, &p);
    events::TriggersSet { trader: p.trader, position_id, tp, sl }.publish(env);
    Ok(())
}

/// Close a position whose take-profit or stop-loss was crossed by an oracle round published after
/// the trigger was set. Fills at that round's price. The executor receives the trigger fee.
pub fn execute_trigger(env: &Env, executor: Address, position_id: u64) -> Result<i128, Error> {
    let p = storage::position(env, position_id)?;
    let quote = AdapterClient::new(env, &storage::config(env).adapter).quote(&p.market);
    if quote.timestamp <= p.trigger_set_at {
        return Err(Error::NotTriggered);
    }
    let price = quote.price;
    let tp_hit = p.tp > 0 && if p.is_long { price >= p.tp } else { price <= p.tp };
    let sl_hit = p.sl > 0 && if p.is_long { price <= p.sl } else { price >= p.sl };
    let kind = if sl_hit {
        CloseKind::StopLoss
    } else if tp_hit {
        CloseKind::TakeProfit
    } else {
        return Err(Error::NotTriggered);
    };
    position::settle(env, &p, price, quote.timestamp, kind, &executor)
}
