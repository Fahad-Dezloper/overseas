use super::*;
use crate::market::MAX_RATE_PER_SECOND;
use crate::Error;
use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
use soroban_sdk::IntoVal;

#[test]
fn markets_registered() {
    let t = setup();
    assert_eq!(t.ex.markets(), vec![&t.env, eur(), xau(), xlm()]);
    assert_eq!(t.ex.market(&eur()).max_leverage, 25);
    assert_eq!(t.ex.market_state(&eur()).last_accrual, TUE);
    // updating keeps one entry per market
    let mut c = market_cfg(25);
    c.enabled = false;
    t.ex.set_market(&eur(), &c);
    assert_eq!(t.ex.markets().len(), 3);
    assert!(!t.ex.market(&eur()).enabled);
}

#[test]
fn set_market_requires_admin_auth() {
    let t = setup();
    t.ex.set_market(&eur(), &market_cfg(10));
    let auths = t.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, t.admin);

    // a stranger's signature is not enough
    let stranger = Address::generate(&t.env);
    let cfg = market_cfg(5);
    let res =
        t.ex.mock_auths(&[MockAuth {
            address: &stranger,
            invoke: &MockAuthInvoke {
                contract: &t.ex.address,
                fn_name: "set_market",
                args: (eur(), cfg.clone()).into_val(&t.env),
                sub_invokes: &[],
            },
        }])
        .try_set_market(&eur(), &cfg);
    assert!(res.is_err());
    assert_eq!(t.ex.market(&eur()).max_leverage, 10);
}

#[test]
fn unknown_market_rejected() {
    let t = setup();
    let res = t.ex.try_set_market(&symbol_short!("JPY"), &market_cfg(10));
    assert_eq!(res.err().unwrap().unwrap(), Error::UnknownMarket);
    assert_eq!(t.ex.try_market(&symbol_short!("JPY")).err().unwrap().unwrap(), Error::UnknownMarket);
}

#[test]
fn bad_market_config_rejected() {
    let t = setup();
    let bad: [fn(&mut MarketConfig); 13] = [
        |c| c.max_leverage = 0,
        |c| c.max_leverage = 101,
        |c| c.min_collateral = 0,
        |c| c.open_fee_bps = 101,
        |c| c.close_fee_bps = 101,
        |c| c.maintenance_margin_bps = 0,
        // 25x with 4% maintenance: a fresh position would already be liquidatable
        |c| c.maintenance_margin_bps = 400,
        |c| c.liquidation_fee_bps = c.maintenance_margin_bps + 1,
        |c| c.max_oi_long = -1,
        |c| c.borrow_rate = MAX_RATE_PER_SECOND + 1,
        |c| c.funding_factor = -1,
        |c| c.max_profit_bps = 0,
        |c| c.max_profit_bps = 100_001,
    ];
    for (i, f) in bad.iter().enumerate() {
        let mut c = market_cfg(25);
        f(&mut c);
        assert_eq!(t.ex.try_set_market(&eur(), &c).err().unwrap().unwrap(), Error::BadConfig, "case {i}");
    }
}

#[test]
fn pause_blocks_deposits_and_requires_admin() {
    let t = setup();
    t.ex.set_paused(&true);
    assert_eq!(t.env.auths()[0].0, t.admin);
    assert!(t.ex.is_paused());
    let lp = t.user(100 * USDC);
    assert_eq!(t.ex.try_deposit(&lp, &(100 * USDC)).err().unwrap().unwrap(), Error::Paused);
    t.ex.set_paused(&false);
    t.ex.deposit(&lp, &(100 * USDC));
}

#[test]
fn withdrawals_work_while_paused() {
    let t = setup();
    let lp = t.lp(100 * USDC);
    t.ex.request_withdraw(&lp, &t.ex.shares(&lp));
    t.ex.set_paused(&true);
    t.advance(crate::DEFAULT_WITHDRAW_COOLDOWN);
    assert_eq!(t.ex.withdraw(&lp), 100 * USDC);
}

#[test]
fn global_params_validated() {
    let t = setup();
    t.ex.set_params(&1_000, &(USDC / 2), &600, &300);
    let c = t.ex.config();
    assert_eq!((c.protocol_fee_bps, c.exec_fee, c.withdraw_cooldown, c.order_expiry), (1_000, USDC / 2, 600, 300));
    for (p, f, w, o) in [(5_001u32, 0i128, 0u64, 300u64), (0, -1, 0, 300), (0, 11 * USDC, 0, 300), (0, 0, 8 * 86_400, 300), (0, 0, 0, 59)] {
        assert_eq!(t.ex.try_set_params(&p, &f, &w, &o).err().unwrap().unwrap(), Error::BadConfig);
    }
}

#[test]
fn admin_handover_and_fee_recipient() {
    let t = setup();
    let next = Address::generate(&t.env);
    t.ex.set_admin(&next);
    assert_eq!(t.ex.config().admin, next);
    let rec = Address::generate(&t.env);
    t.ex.set_fee_recipient(&rec);
    assert_eq!(t.env.auths()[0].0, next);
    assert_eq!(t.ex.config().fee_recipient, rec);
}
