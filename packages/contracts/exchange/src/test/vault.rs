use super::*;
use crate::math::{side_liability, side_pnl};
use crate::storage::{self, MarketState, Side};
use crate::vault::{assets_for_shares, shares_for_deposit, MIN_DEPOSIT, VIRTUAL_SHARES};
use crate::Error;

#[test]
fn deposit_mints_shares_and_moves_usdc() {
    let t = setup();
    let lp = t.user(1_000 * USDC);
    let shares = t.ex.deposit(&lp, &(1_000 * USDC));
    assert_eq!(shares, 1_000 * USDC * VIRTUAL_SHARES);
    assert_eq!(t.ex.shares(&lp), shares);
    assert_eq!(t.usdc.balance(&lp), 0);
    let v = t.ex.vault();
    assert_eq!(v.assets, 1_000 * USDC);
    assert_eq!(v.nav, 1_000 * USDC);
    assert_eq!(v.total_shares, shares);
    t.assert_conserved();
}

#[test]
fn second_depositor_gets_proportional_shares() {
    let t = setup();
    let a = t.lp(1_000 * USDC);
    let b = t.lp(500 * USDC);
    assert_eq!(t.ex.shares(&b) * 2, t.ex.shares(&a));
}

#[test]
fn dust_deposit_rejected() {
    let t = setup();
    let lp = t.user(USDC);
    assert_eq!(t.ex.try_deposit(&lp, &(MIN_DEPOSIT - 1)).err().unwrap().unwrap(), Error::InvalidAmount);
}

#[test]
fn withdraw_after_cooldown_returns_assets() {
    let t = setup();
    let lp = t.lp(1_000 * USDC);
    let shares = t.ex.shares(&lp);
    let unlock = t.ex.request_withdraw(&lp, &shares);
    assert_eq!(unlock, t.now() + crate::DEFAULT_WITHDRAW_COOLDOWN);
    assert_eq!(t.ex.shares(&lp), 0);
    assert_eq!(t.ex.pending_withdrawal(&lp).get(0).unwrap().shares, shares);

    assert_eq!(t.ex.try_withdraw(&lp).err().unwrap().unwrap(), Error::CooldownActive);
    t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN - 1);
    assert_eq!(t.ex.try_withdraw(&lp).err().unwrap().unwrap(), Error::CooldownActive);
    t.advance(1);
    let out = t.ex.withdraw(&lp);
    assert_eq!(out, 1_000 * USDC);
    assert_eq!(t.usdc.balance(&lp), 1_000 * USDC);
    assert_eq!(t.ex.vault().total_shares, 0);
    assert_eq!(t.ex.pending_withdrawal(&lp).len(), 0);
    assert_eq!(t.ex.try_withdraw(&lp).err().unwrap().unwrap(), Error::NoPendingWithdrawal);
    t.assert_conserved();
}

#[test]
fn cannot_queue_more_than_held_and_cancel_returns_shares() {
    let t = setup();
    let lp = t.lp(100 * USDC);
    let shares = t.ex.shares(&lp);
    assert_eq!(t.ex.try_request_withdraw(&lp, &(shares + 1)).err().unwrap().unwrap(), Error::InsufficientShares);
    assert_eq!(t.ex.try_request_withdraw(&lp, &0).err().unwrap().unwrap(), Error::InvalidAmount);
    t.ex.request_withdraw(&lp, &(shares / 2));
    // a second request adds to the queue and restarts the cooldown
    t.advance(1_000);
    let unlock = t.ex.request_withdraw(&lp, &(shares / 4));
    assert_eq!(unlock, t.now() + crate::DEFAULT_WITHDRAW_COOLDOWN);
    assert_eq!(t.ex.pending_withdrawal(&lp).get(0).unwrap().shares, shares / 2 + shares / 4);
    assert_eq!(t.ex.cancel_withdraw(&lp), shares / 2 + shares / 4);
    assert_eq!(t.ex.shares(&lp), shares);
    assert_eq!(t.ex.try_cancel_withdraw(&lp).err().unwrap().unwrap(), Error::NoPendingWithdrawal);
}

#[test]
fn share_math_rounds_in_vaults_favour() {
    // deposit then immediate redeem never returns more than was put in
    for (nav, supply, amount) in [(1_000 * USDC, 1_000 * USDC * VIRTUAL_SHARES, 7), (3, 0, 10), (999_999_999, 123_456_789_000, 33_333_333)]
    {
        let s = shares_for_deposit(amount, supply, nav).unwrap();
        let back = assets_for_shares(s, supply + s, nav + amount).unwrap();
        assert!(back <= amount, "nav={nav} supply={supply} amount={amount} back={back}");
    }
}

#[test]
fn first_depositor_inflation_attack_blocked() {
    let t = setup();
    // attacker makes the smallest allowed deposit, then "donates" a large amount directly
    let attacker = t.user(10_001 * USDC);
    t.ex.deposit(&attacker, &MIN_DEPOSIT);
    t.usdc.transfer(&attacker, &t.ex.address, &(10_000 * USDC));
    // the donation is not vault assets: share price is unchanged
    assert_eq!(t.ex.vault().nav, MIN_DEPOSIT);

    let victim = t.user(5_000 * USDC);
    let shares = t.ex.deposit(&victim, &(5_000 * USDC));
    assert!(shares > 0);
    t.ex.request_withdraw(&victim, &shares);
    t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN);
    let out = t.ex.withdraw(&victim);
    assert!(out >= 5_000 * USDC - 1, "victim lost {}", 5_000 * USDC - out);
}

#[test]
fn aggregate_pnl_matches_per_position_pnl() {
    // two longs at different entries: aggregate side PnL equals the sum of position PnLs (±rounding)
    let positions = [(1_000 * USDC, 108 * P14 / 100), (2_500 * USDC, 110 * P14 / 100)];
    let mut side = Side::default();
    for (size, entry) in positions {
        side.size += size;
        side.units += size * P14 / entry;
    }
    for price in [100 * P14 / 100, 109 * P14 / 100, 125 * P14 / 100] {
        let expected: i128 = positions.iter().map(|(s, e)| fx_math::pnl(*s, *e, price, true).unwrap()).sum();
        let long = side_pnl(&side, price, true).unwrap();
        let short = side_pnl(&side, price, false).unwrap();
        assert!((long - expected).abs() <= 2, "long {long} vs {expected}");
        assert!((short + expected).abs() <= 2, "short {short} vs {}", -expected);
    }
}

#[test]
fn liability_capped_by_collateral_and_max_profit() {
    let side = Side { size: 1_000 * USDC, units: 1_000 * USDC, collateral: 100 * USDC, max_profit: 300 * USDC };
    // price halves: long PnL is -500 but the vault can only collect the 100 collateral
    assert_eq!(side_liability(&side, P14 / 2, true).unwrap(), -100 * USDC);
    // price x2: long PnL +1000 but payout is capped at 300
    assert_eq!(side_liability(&side, 2 * P14, true).unwrap(), 300 * USDC);
}

/// Seed open interest directly in storage so the vault-side valuation can be tested on its own.
fn seed_long_eur(t: &T, size: i128, entry: i128, collateral: i128) {
    t.env.as_contract(&t.ex.address, || {
        let mut st = MarketState { last_price: entry, ..Default::default() };
        st.long = Side { size, units: size * P14 / entry, collateral, max_profit: collateral * 9 };
        storage::set_market_state(&t.env, &eur(), &st);
        storage::set_markets(&t.env, &soroban_sdk::vec![&t.env, eur()]);
    });
}

#[test]
fn nav_moves_against_trader_pnl() {
    let t = setup();
    let lp = t.lp(10_000 * USDC);
    seed_long_eur(&t, 1_000 * USDC, P14, 100 * USDC);

    t.price(&eur(), 110 * P14 / 100); // traders +10% on 1000 = +100
    let v = t.ex.vault();
    assert_eq!(v.trader_pnl, 100 * USDC);
    assert_eq!(v.nav, 9_900 * USDC);

    // a new LP buys in at the lower share price
    let b = t.user(990 * USDC);
    let sb = t.ex.deposit(&b, &(990 * USDC));
    let sa = t.ex.shares(&lp);
    assert!((sa / 10 - sb).abs() <= VIRTUAL_SHARES, "{sa} {sb}");

    t.advance(ROUND);
    t.price(&eur(), 95 * P14 / 100); // traders -5% on 1000 = -50 (within collateral)
    let v = t.ex.vault();
    assert_eq!(v.trader_pnl, -50 * USDC);
    assert_eq!(v.nav, 10_990 * USDC + 50 * USDC);

    t.advance(ROUND);
    t.price(&eur(), 50 * P14 / 100); // -500 but only 100 of collateral can be collected
    assert_eq!(t.ex.vault().trader_pnl, -100 * USDC);
}

#[test]
fn nav_uses_last_fill_price_while_market_closed() {
    let t = setup();
    t.lp(1_000 * USDC);
    seed_long_eur(&t, 1_000 * USDC, P14, 100 * USDC);
    t.env.as_contract(&t.ex.address, || {
        let mut st = storage::market_state(&t.env, &eur());
        st.last_price = 102 * P14 / 100;
        storage::set_market_state(&t.env, &eur(), &st);
    });
    // Saturday: the adapter refuses FX quotes, so NAV falls back to the last fill price
    t.set_time(TUE + 4 * 86_400);
    assert_eq!(t.ex.vault().trader_pnl, 20 * USDC);
}

#[test]
fn withdraw_blocked_below_reserve() {
    let t = setup();
    let lp = t.lp(1_000 * USDC);
    t.price(&eur(), P14);
    seed_long_eur(&t, 1_000 * USDC, P14, 100 * USDC);
    t.env.as_contract(&t.ex.address, || {
        let mut b = storage::balances(&t.env);
        b.reserved = 900 * USDC;
        storage::set_balances(&t.env, &b);
    });
    let all = t.ex.shares(&lp);
    t.ex.request_withdraw(&lp, &all);
    t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN);
    t.price(&eur(), P14);
    assert_eq!(t.ex.try_withdraw(&lp).err().unwrap().unwrap(), Error::InsufficientLiquidity);
    // a partial withdrawal that keeps the reserve covered succeeds
    t.ex.cancel_withdraw(&lp);
    t.ex.request_withdraw(&lp, &(all / 20));
    t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN);
    t.price(&eur(), P14);
    assert_eq!(t.ex.withdraw(&lp), 50 * USDC);
}
