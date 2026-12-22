use super::*;
use crate::{Error, OpenResult};

const EXEC_FEE: i128 = crate::DEFAULT_EXEC_FEE;
const COLLATERAL: i128 = 10_125 * USDC / 100;

/// 25x long EUR: 101.25 collateral (100 after the open fee), 2500 notional, entry 1.00.
fn leveraged_long(t: &T, trader: &Address) -> u64 {
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    t.open(trader, &eur(), true, COLLATERAL, 2_500 * USDC, P14)
}

#[test]
fn liquidates_below_maintenance_margin() {
    let t = setup();
    let trader = t.user(COLLATERAL + EXEC_FEE);
    let id = leveraged_long(&t, &trader);
    let liquidator = Address::generate(&t.env);

    t.next_round(&eur(), 97 * P14 / 100); // -75: equity 25 ≥ maintenance 12.5
    let h = t.ex.health(&id);
    assert_eq!((h.equity, h.maintenance, h.liquidatable), (25 * USDC, 125 * USDC / 10, false));
    assert_eq!(t.ex.try_liquidate(&liquidator, &id).err().unwrap().unwrap(), Error::NotLiquidatable);

    t.next_round(&eur(), 96 * P14 / 100); // -100: equity 0
    assert!(t.ex.health(&id).liquidatable);
    let vault_before = t.ex.balances().vault_assets;
    let reward = t.ex.liquidate(&liquidator, &id);
    assert_eq!(reward, 625 * USDC / 100); // 0.25% of 2500
    assert_eq!(t.usdc.balance(&liquidator), reward);
    assert_eq!(t.usdc.balance(&trader), 0);
    assert_eq!(t.ex.balances().vault_assets, vault_before + 100 * USDC - reward);
    assert_eq!(t.ex.try_position(&id).err().unwrap().unwrap(), Error::PositionNotFound);
    assert_eq!(t.ex.balances().reserved, 0);
    t.assert_conserved();
}

#[test]
fn never_liquidates_healthy_positions() {
    let t = setup();
    let trader = t.user(COLLATERAL + EXEC_FEE);
    let id = leveraged_long(&t, &trader);
    // walk the price down in 0.1% steps; liquidation must fail exactly while healthy
    for step in 0..60 {
        let price = P14 - step * P14 / 1_000;
        t.next_round(&eur(), price);
        let h = t.ex.health(&id);
        let res = t.ex.try_liquidate(&t.keeper(), &id);
        if h.liquidatable {
            assert!(res.is_ok(), "step {step}");
            assert!(step >= 35, "liquidated too early at step {step}");
            t.assert_conserved();
            return;
        }
        assert_eq!(res.err().unwrap().unwrap(), Error::NotLiquidatable, "step {step}");
    }
    panic!("never became liquidatable");
}

#[test]
fn accrued_fees_count_towards_liquidation() {
    let t = setup();
    let mut c = market_cfg(25);
    c.max_oi_long = 2_500 * USDC;
    c.max_oi_short = 0;
    c.borrow_rate = crate::market::MAX_RATE_PER_SECOND; // 1000%/yr at full utilisation
    t.ex.set_market(&eur(), &c);
    let trader = t.user(COLLATERAL + EXEC_FEE);
    let id = leveraged_long(&t, &trader);
    assert!(!t.ex.health(&id).liquidatable);
    // two days at 1000%/yr on 2500 ≈ 137 USDC of borrow fees, price unchanged
    t.advance(2 * 86_400);
    t.price(&eur(), P14);
    let h = t.ex.health(&id);
    assert!(h.borrow_fee > 100 * USDC && h.liquidatable, "{h:?}");
    t.ex.liquidate(&t.keeper(), &id);
    t.assert_conserved();
}

#[test]
fn liquidation_refunds_escrowed_fees_to_trader() {
    let t = setup();
    let trader = t.user(COLLATERAL + 3 * EXEC_FEE);
    let id = leveraged_long(&t, &trader);
    t.ex.set_triggers(&id, &(2 * P14), &0);
    t.ex.request_close(&id, &(2 * P14)); // a limit that won't fill
    t.next_round(&eur(), 95 * P14 / 100);
    t.ex.liquidate(&t.keeper(), &id);
    assert_eq!(t.usdc.balance(&trader), 2 * EXEC_FEE);
    t.assert_conserved();
}

#[test]
fn take_profit_triggers_on_a_later_round() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let keeper = Address::generate(&t.env);
    let tp = 105 * P14 / 100;
    let order = t.ex.request_open(&trader, &eur(), &true, &(100 * USDC), &(1_000 * USDC), &i128::MAX, &tp, &(95 * P14 / 100));
    t.next_round(&eur(), P14);
    let OpenResult::Opened(id) = t.ex.execute_open(&keeper, &order) else { panic!() };
    assert_eq!(t.ex.position(&id).trigger_fee, EXEC_FEE);
    assert_eq!(t.ex.try_execute_trigger(&keeper, &id).err().unwrap().unwrap(), Error::NotTriggered);

    t.next_round(&eur(), 104 * P14 / 100);
    assert_eq!(t.ex.try_execute_trigger(&keeper, &id).err().unwrap().unwrap(), Error::NotTriggered);
    t.next_round(&eur(), 106 * P14 / 100); // crosses TP; fills at the round price
    let payout = t.ex.execute_trigger(&keeper, &id);
    assert_eq!(payout, 995 * USDC / 10 + 60 * USDC - USDC / 2);
    assert_eq!(t.usdc.balance(&keeper), 2 * EXEC_FEE); // open + trigger
    t.assert_conserved();
}

#[test]
fn stop_loss_triggers_for_short() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&xau(), 2_000 * P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &xau(), false, 100 * USDC, 1_000 * USDC, 2_000 * P14);
    t.ex.set_triggers(&id, &0, &(2_040 * P14));
    t.next_round(&xau(), 2_030 * P14);
    assert_eq!(t.ex.try_execute_trigger(&t.keeper(), &id).err().unwrap().unwrap(), Error::NotTriggered);
    t.next_round(&xau(), 2_050 * P14);
    let payout = t.ex.execute_trigger(&t.keeper(), &id);
    assert_eq!(payout, 995 * USDC / 10 - 25 * USDC - USDC / 2);
    t.assert_conserved();
}

#[test]
fn triggers_ignore_rounds_seen_before_they_were_set() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.next_round(&eur(), 110 * P14 / 100);
    // trader sees 1.10 on screen and sets TP just below it: must not fill at the visible round
    t.advance(10);
    t.ex.set_triggers(&id, &(109 * P14 / 100), &0);
    assert_eq!(t.ex.try_execute_trigger(&t.keeper(), &id).err().unwrap().unwrap(), Error::NotTriggered);
    t.next_round(&eur(), 109 * P14 / 100);
    assert!(t.ex.execute_trigger(&t.keeper(), &id) > 0);
}

#[test]
fn clearing_triggers_refunds_fee() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 2 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.ex.set_triggers(&id, &(2 * P14), &0);
    t.ex.set_triggers(&id, &(3 * P14), &(P14 / 2)); // updating does not charge again
    assert_eq!(t.usdc.balance(&trader), 0);
    t.ex.set_triggers(&id, &0, &0);
    assert_eq!(t.usdc.balance(&trader), EXEC_FEE);
    assert_eq!(t.ex.try_set_triggers(&id, &-1, &0).err().unwrap().unwrap(), Error::InvalidAmount);
    t.assert_conserved();
}

#[test]
fn closing_refunds_unused_trigger_fee() {
    let t = setup();
    t.lp(100_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(100 * USDC + 3 * EXEC_FEE);
    let id = t.open(&trader, &eur(), true, 100 * USDC, 1_000 * USDC, P14);
    t.ex.set_triggers(&id, &(2 * P14), &0);
    let payout = t.close(id, P14);
    assert_eq!(t.usdc.balance(&trader), payout + EXEC_FEE);
    t.assert_conserved();
}
