//! Every state-changing call publishes an event the indexer can consume.
use super::*;
use soroban_sdk::testutils::Events;
use soroban_sdk::xdr::{ContractEventBody, ScVal};
use std::{string::String, vec::Vec};

const EXEC_FEE: i128 = crate::DEFAULT_EXEC_FEE;

fn emitted(t: &T) -> Vec<String> {
    let all = t.env.events().all().filter_by_contract(&t.ex.address);
    all.events()
        .iter()
        .map(|e| {
            let ContractEventBody::V0(body) = &e.body;
            match &body.topics[0] {
                ScVal::Symbol(s) => s.to_utf8_string().unwrap(),
                other => panic!("unexpected topic {other:?}"),
            }
        })
        .collect()
}

fn assert_emits(t: &T, topic: &str) {
    let got = emitted(t);
    assert!(got.iter().any(|g| g == topic), "expected `{topic}` event, got {got:?}");
}

#[test]
fn state_changes_emit_events() {
    let t = setup();
    t.ex.set_market(&eur(), &market_cfg(25));
    assert_emits(&t, "market_set");
    t.ex.set_params(&2_000, &EXEC_FEE, &3_600, &900);
    assert_emits(&t, "config");
    t.ex.set_paused(&false);
    assert_emits(&t, "paused");

    let lp = t.lp(10_000 * USDC);
    assert_emits(&t, "deposit");
    t.ex.request_withdraw(&lp, &1);
    assert_emits(&t, "withdraw_req");
    t.ex.cancel_withdraw(&lp);
    assert_emits(&t, "withdraw_cancel");

    t.price(&eur(), P14);
    let trader = t.user(1_000 * USDC);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    assert_emits(&t, "order");
    t.next_round(&eur(), P14);
    t.ex.execute_open(&t.keeper(), &order);
    assert_emits(&t, "open");
    let id = t.ex.position(&(order + 1)).id;
    t.ex.set_triggers(&id, &(2 * P14), &0);
    assert_emits(&t, "triggers");
    t.ex.request_close(&id, &(2 * P14));
    assert_emits(&t, "close_req");
    t.next_round(&eur(), P14);
    t.ex.execute_close(&t.keeper(), &id);
    assert_emits(&t, "close_cancel");
    t.ex.request_close(&id, &0);
    t.next_round(&eur(), P14);
    t.ex.execute_close(&t.keeper(), &id);
    assert_emits(&t, "close");

    let order = t.request(&trader, &eur(), true, 100 * USDC, 2_400 * USDC);
    t.next_round(&eur(), P14 * 101 / 100);
    t.ex.execute_open(&t.keeper(), &order);
    t.next_round(&eur(), P14 * 96 / 100);
    t.ex.liquidate(&t.keeper(), &(order + 1));
    assert_emits(&t, "liquidate");

    let order = t.ex.request_open(&trader, &eur(), &true, &(100 * USDC), &(1_000 * USDC), &1, &0, &0);
    t.next_round(&eur(), P14);
    t.ex.execute_open(&t.keeper(), &order);
    assert_emits(&t, "order_cancel");

    t.ex.claim_protocol_fees();
    assert_emits(&t, "fees_claimed");
}

#[test]
fn storage_ttl_extended_on_touch() {
    use crate::storage::{Key, TTL_EXTEND};
    use soroban_sdk::testutils::storage::{Instance, Persistent};
    let t = setup();
    let lp = t.lp(1_000 * USDC);
    t.price(&eur(), P14);
    let trader = t.user(200 * USDC);
    let order = t.request(&trader, &eur(), true, 100 * USDC, 1_000 * USDC);
    t.next_round(&eur(), P14);
    t.ex.execute_open(&t.keeper(), &order);
    t.env.as_contract(&t.ex.address, || {
        let p = t.env.storage().persistent();
        for key in [Key::Shares(lp.clone()), Key::Position(order + 1), Key::Market(eur()), Key::MarketState(eur())] {
            assert!(p.get_ttl(&key) >= TTL_EXTEND - 1, "entry not extended");
        }
        assert!(t.env.storage().instance().get_ttl() >= TTL_EXTEND - 1);
    });
}
