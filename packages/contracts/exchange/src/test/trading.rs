use super::*;
use crate::{reason, Error};
use soroban_sdk::InvokeError;

const EXEC_FEE: i128 = crate::DEFAULT_EXEC_FEE;

/// Error raised by the oracle adapter and propagated through the exchange.
fn adapter_err(code: u32) -> Result<Error, InvokeError> {
    Err(InvokeError::Contract(code))
}

#[test]
fn long_profit_settled_against_vault() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);

    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    let p = t.ex.position(&id);
    assert_eq!(p.entry_price, P14);
    assert_eq!(p.collateral, 100 * USDC - USDC / 2); // 0.05% open fee on 1000
    assert_eq!(p.max_profit, p.collateral * 9);
    assert_eq!(t.ex.balances().reserved, p.max_profit);
    t.assert_conserved();

    let payout = t.close(id, 110 * P14 / 100); // +10% on 1000 notional
    assert_eq!(payout, 995 * USDC / 10 + 100 * USDC - USDC / 2);
    assert_eq!(t.usdc.balance(&trader), payout);
    let b = t.ex.balances();
    // vault: +0.4 open fee, -100 profit, +0.4 close fee (protocol keeps 20% of each fee)
    assert_eq!(b.vault_assets, 100_000 * USDC + 4 * USDC / 10 - 100 * USDC + 4 * USDC / 10);
    assert_eq!(b.protocol_fees, 2 * USDC / 10);
    assert_eq!((b.collateral, b.reserved, b.escrow), (0, 0, 0));
    assert_eq!(t.ex.market_state(&eur()).long, crate::Side::default());
    assert_eq!(t.ex.try_position(&id).err().unwrap().unwrap(), Error::PositionNotFound);
    t.assert_conserved();
}

#[test]
fn short_loss_goes_to_vault() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&xau(), 2_000 * P14);
    let trader = t.user(200 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &xau(), false, 200 * USDC, 2_000 * USDC, 2_000 * P14);
    let payout = t.close(id, 2_050 * P14); // gold +2.5% → short loses 50
    assert_eq!(payout, 199 * USDC - 50 * USDC - USDC);
    let b = t.ex.balances();
    assert_eq!(b.vault_assets, 100_000 * USDC + 50 * USDC + 16 * USDC / 10);
    t.assert_conserved();
}

#[test]
fn cannot_fill_at_the_visible_price() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14); // round already on screen
    t.advance(60);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    // the visible round is older than the order: no fill until the next round exists
    assert_eq!(t.ex.try_execute_open(&t.keeper(), &order).err().unwrap(), adapter_err(7));
    t.next_round(&eur(), 105 * P14 / 100);
    let OpenResult::Opened(id) = t.ex.execute_open(&t.keeper(), &order) else { panic!() };
    assert_eq!(t.ex.position(&id).entry_price, 105 * P14 / 100);
}

#[test]
fn slippage_refunds_instead_of_filling() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let keeper = Address::generate(&t.env);
    let order = t.ex.request_open(&trader, &eur(), &true, &(100 * USDC), &(1_000 * USDC), &P14, &0, &0);
    assert_eq!(t.usdc.balance(&trader), 0);
    assert_eq!(t.ex.balances().escrow, 100 * USDC + EXEC_FEE);
    t.next_round(&eur(), 101 * P14 / 100); // long would pay more than accepted
    assert_eq!(t.ex.execute_open(&keeper, &order), OpenResult::Refunded(reason::SLIPPAGE));
    assert_eq!(t.usdc.balance(&trader), 100 * USDC);
    assert_eq!(t.usdc.balance(&keeper), EXEC_FEE);
    assert_eq!(t.ex.try_order(&order).err().unwrap().unwrap(), Error::OrderNotFound);
    t.assert_conserved();

    // short with a floor that the fill respects
    let trader = t.user(100 * USDC + EXEC_FEE);
    let order = t.ex.request_open(&trader, &eur(), &false, &(100 * USDC), &(1_000 * USDC), &P14, &0, &0);
    t.next_round(&eur(), 102 * P14 / 100);
    assert!(matches!(t.ex.execute_open(&keeper, &order), OpenResult::Opened(_)));
}

#[test]
fn cancel_only_after_expiry_and_when_unfillable() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    assert_eq!(t.ex.try_cancel_order(&order).err().unwrap().unwrap(), Error::NotExpired);

    // a fill round exists: the trader cannot back out after seeing it
    t.next_round(&eur(), 90 * P14 / 100);
    t.advance(crate::DEFAULT_ORDER_EXPIRY);
    t.price(&eur(), 90 * P14 / 100);
    assert_eq!(t.ex.try_cancel_order(&order).err().unwrap().unwrap(), Error::StillExecutable);
}

#[test]
fn cancel_refunds_everything_when_keepers_never_filled() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    t.advance(crate::DEFAULT_ORDER_EXPIRY); // oracle stopped: no round after the order
    t.ex.cancel_order(&order);
    assert_eq!(t.usdc.balance(&trader), 100 * USDC + EXEC_FEE);
    t.assert_conserved();
}

#[test]
fn market_closed_at_execution_refunds() {
    let t = setup();
    t.lp(10_000 * USDC);
    let fri_2058 = TUE + 3 * 86_400 + 10 * 3_600 + 18 * 60; // Friday 20:58 UTC
    t.set_time(fri_2058);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    t.next_round(&eur(), P14); // 21:00, weekend close starts
    assert_eq!(t.ex.execute_open(&t.keeper(), &order), OpenResult::Refunded(reason::MARKET_CLOSED));
    assert_eq!(t.usdc.balance(&trader), 100 * USDC);
}

#[test]
fn pause_blocks_new_orders_and_refunds_pending_ones() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(200 * USDC + 2 * EXEC_FEE);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    t.ex.set_paused(&true);
    let res = t.ex.try_request_open(&trader, &eur(), &true, &(100 * USDC), &(1_000 * USDC), &i128::MAX, &0, &0);
    assert_eq!(res.err().unwrap().unwrap(), Error::Paused);
    t.next_round(&eur(), P14);
    assert_eq!(t.ex.execute_open(&t.keeper(), &order), OpenResult::Refunded(reason::PAUSED));
    t.assert_conserved();
}

#[test]
fn disabled_market_rejects_orders() {
    let t = setup();
    let mut c = market_cfg(25);
    c.enabled = false;
    t.ex.set_market(&eur(), &c);
    let trader = t.user(100 * USDC + EXEC_FEE);
    let res = t.ex.try_request_open(&trader, &eur(), &true, &(100 * USDC), &(1_000 * USDC), &i128::MAX, &0, &0);
    assert_eq!(res.err().unwrap().unwrap(), Error::MarketDisabled);
}

#[test]
fn order_limits_enforced() {
    let t = setup();
    t.lp(10_000 * USDC);
    let trader = t.user(100_000 * USDC);
    let req = |m: &Symbol, coll: i128, size: i128| {
        t.ex.try_request_open(&trader, m, &true, &coll, &size, &i128::MAX, &0, &0).err().map(|e| e.unwrap())
    };
    // 10x max on XLM; the open fee is taken from collateral before the leverage check
    assert_eq!(req(&xlm(), 100 * USDC, 1_000 * USDC), Some(Error::LeverageTooHigh));
    assert_eq!(req(&xlm(), 101 * USDC, 1_000 * USDC), None);
    assert_eq!(req(&eur(), 5 * USDC, 50 * USDC), Some(Error::CollateralTooLow));
    assert_eq!(req(&eur(), 0, 50 * USDC), Some(Error::InvalidAmount));
    // vault of ~10k can reserve 900% for at most ~1.1k of collateral
    assert_eq!(req(&eur(), 2_000 * USDC, 2_000 * USDC), Some(Error::InsufficientLiquidity));
    let mut c = market_cfg(25);
    c.max_oi_long = 500 * USDC;
    t.ex.set_market(&eur(), &c);
    assert_eq!(req(&eur(), 100 * USDC, 501 * USDC), Some(Error::OpenInterestCap));
}

#[test]
fn limits_rechecked_at_fill() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let a = t.user(100 * USDC + EXEC_FEE);
    let b = t.user(100 * USDC + EXEC_FEE);
    let mut c = market_cfg(25);
    c.max_oi_long = 1_500 * USDC;
    t.ex.set_market(&eur(), &c);
    let oa = t.request(&a, &eur(), true, 100 * USDC, 1_000 * USDC);
    let ob = t.request(&b, &eur(), true, 100 * USDC, 1_000 * USDC);
    t.next_round(&eur(), P14);
    assert!(matches!(t.ex.execute_open(&t.keeper(), &oa), OpenResult::Opened(_)));
    assert_eq!(t.ex.execute_open(&t.keeper(), &ob), OpenResult::Refunded(reason::LIMITS));
    t.assert_conserved();
}

#[test]
fn close_slippage_keeps_position_open() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 3 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.ex.request_close(&id, &P14); // sell at 1.00 or better
    assert_eq!(t.ex.try_request_close(&id, &P14).err().unwrap().unwrap(), Error::CloseAlreadyRequested);
    t.next_round(&eur(), 99 * P14 / 100);
    assert_eq!(t.ex.execute_close(&t.keeper(), &id), CloseResult::Cancelled(reason::SLIPPAGE));
    assert_eq!(t.ex.position(&id).close_at, 0);
    assert_eq!(t.ex.try_execute_close(&t.keeper(), &id).err().unwrap().unwrap(), Error::NoCloseRequested);
    t.assert_conserved();
    // close again without a limit
    t.ex.request_close(&id, &0);
    t.next_round(&eur(), 99 * P14 / 100);
    assert!(matches!(t.ex.execute_close(&t.keeper(), &id), CloseResult::Closed(_)));
    t.assert_conserved();
}

#[test]
fn close_requires_trader_auth() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.ex.request_close(&id, &0);
    assert_eq!(t.env.auths()[0].0, trader);
}

#[test]
fn cancel_close_after_expiry_when_unfillable() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.ex.request_close(&id, &0);
    assert_eq!(t.ex.try_cancel_close(&id).err().unwrap().unwrap(), Error::NotExpired);
    t.advance(crate::DEFAULT_ORDER_EXPIRY);
    t.ex.cancel_close(&id);
    assert_eq!(t.usdc.balance(&trader), EXEC_FEE);
    t.assert_conserved();
}

#[test]
fn profit_capped_at_max_profit() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&xlm(), P14 / 4);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &xlm(), true, 100 * USDC, 900 * USDC, P14 / 4);
    let p = t.ex.position(&id);
    let payout = t.close(id, P14 * 2); // price x8 → PnL +6300, capped at 900% of collateral
    assert_eq!(payout, p.collateral + p.max_profit);
    let b = t.ex.balances();
    assert_eq!(b.vault_assets, 100_000 * USDC + (USDC * 45 / 100 - USDC * 9 / 100) - p.max_profit);
    t.assert_conserved();
}

#[test]
fn protocol_fees_claimed_by_recipient() {
    let t = setup();
    t.lp(10_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.close(id, P14);
    let rec = Address::generate(&t.env);
    t.ex.set_fee_recipient(&rec);
    assert_eq!(t.ex.claim_protocol_fees(), 2 * USDC / 10);
    assert_eq!(t.env.auths()[0].0, rec);
    assert_eq!(t.usdc.balance(&rec), 2 * USDC / 10);
    assert_eq!(t.ex.claim_protocol_fees(), 0);
    t.assert_conserved();
}
