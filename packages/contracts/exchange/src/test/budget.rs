//! Resource use of the main entry points, measured on the release WASM builds (VM instantiation
//! and WASM execution included). Build first with `stellar contract build`; skipped otherwise.
//! Run with `cargo test -p exchange budget -- --nocapture` to print the table.
use super::*;
use crate::{ExchangeClient, OpenResult};
use soroban_sdk::testutils::cost_estimate::InvocationResources;
use std::{format, fs, path::PathBuf, println, string::String, vec::Vec};

fn wasm(name: &str) -> Option<Vec<u8>> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../target/wasm32v1-none/release").join(name);
    fs::read(path).ok()
}

fn row(name: &str, r: &InvocationResources) -> String {
    format!(
        "| {name:<16} | {:>11} | {:>9} | {:>5} | {:>6} | {:>11} |",
        r.instructions,
        r.mem_bytes,
        r.disk_read_entries + r.memory_read_entries,
        r.write_entries,
        r.write_bytes
    )
}

#[test]
fn resource_use_of_main_entry_points() {
    let (Some(ex_wasm), Some(ad_wasm), Some(or_wasm)) = (wasm("exchange.wasm"), wasm("oracle_adapter.wasm"), wasm("test_oracle.wasm"))
    else {
        println!("budget test skipped: run `stellar contract build` first");
        return;
    };
    let env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().set_timestamp(TUE);
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let usdc_admin = StellarAssetClient::new(&env, &sac.address());
    let oracle_id = env.register(or_wasm.as_slice(), (admin.clone(), Asset::Other(symbol_short!("USD")), 14u32, 300u32));
    let adapter_id = env.register(ad_wasm.as_slice(), (admin.clone(),));
    let oracle = TestOracleClient::new(&env, &oracle_id);
    let adapter = OracleAdapterClient::new(&env, &adapter_id);
    for m in [eur(), xau(), xlm()] {
        adapter.set_market(
            &m,
            &Source { oracle: oracle_id.clone(), asset: Asset::Other(m.clone()) },
            &vec![&env],
            &false,
            &900,
            &100,
            &(m != xlm()),
        );
    }
    let ex_id = env.register(ex_wasm.as_slice(), (admin.clone(), sac.address(), adapter_id));
    let ex = ExchangeClient::new(&env, &ex_id);
    for (m, lev) in [(eur(), 25), (xau(), 20), (xlm(), 10)] {
        let mut c = market_cfg(lev);
        c.borrow_rate = fx_math::RATE_SCALE / 10 / crate::market::YEAR;
        c.funding_factor = fx_math::RATE_SCALE / crate::market::YEAR;
        ex.set_market(&m, &c);
    }
    let set_price = |p: i128, ts: u64| {
        for m in [eur(), xau(), xlm()] {
            oracle.set_prices(&vec![&env, (Asset::Other(m), p)], &ts);
        }
    };
    let lp = Address::generate(&env);
    let trader = Address::generate(&env);
    usdc_admin.mint(&lp, &(100_000 * USDC));
    usdc_admin.mint(&trader, &(10_000 * USDC));
    set_price(P14, TUE);
    ex.deposit(&lp, &(10_000 * USDC));
    // open interest in every market, so vault valuation reads all of them
    let bg: Vec<u64> =
        [xau(), xlm()].iter().map(|m| ex.request_open(&trader, m, &false, &(100 * USDC), &(500 * USDC), &1, &0, &0)).collect();
    env.ledger().set_timestamp(TUE + 300);
    set_price(P14, TUE + 300);
    for o in bg {
        ex.execute_open(&admin, &o);
    }

    let mut rows = Vec::new();
    ex.deposit(&lp, &(50_000 * USDC));
    rows.push(row("deposit", &env.cost_estimate().resources()));
    let order = ex.request_open(&trader, &eur(), &true, &(100 * USDC), &(2_000 * USDC), &i128::MAX, &0, &(P14 * 9 / 10));
    rows.push(row("request_open", &env.cost_estimate().resources()));
    env.ledger().set_timestamp(TUE + 600);
    set_price(P14, TUE + 600);
    let OpenResult::Opened(id) = ex.execute_open(&admin, &order) else { panic!() };
    let open = env.cost_estimate().resources();
    rows.push(row("execute_open", &open));
    ex.request_close(&id, &0);
    rows.push(row("request_close", &env.cost_estimate().resources()));
    env.ledger().set_timestamp(TUE + 900);
    set_price(P14 * 101 / 100, TUE + 900);
    ex.execute_close(&admin, &id);
    let close = env.cost_estimate().resources();
    rows.push(row("execute_close", &close));

    let id = {
        let o = ex.request_open(&trader, &eur(), &true, &(100 * USDC), &(2_000 * USDC), &i128::MAX, &0, &0);
        env.ledger().set_timestamp(TUE + 1_200);
        set_price(P14, TUE + 1_200);
        let OpenResult::Opened(id) = ex.execute_open(&admin, &o) else { panic!() };
        id
    };
    env.ledger().set_timestamp(TUE + 1_500);
    set_price(P14 * 94 / 100, TUE + 1_500);
    ex.liquidate(&admin, &id);
    let liq = env.cost_estimate().resources();
    rows.push(row("liquidate", &liq));
    ex.vault();
    rows.push(row("vault (view)", &env.cost_estimate().resources()));

    println!("| call             | cpu instr.  | mem bytes | reads | writes | write bytes |");
    for r in &rows {
        println!("{r}");
    }
    // Stay far below the per-transaction network limits (100M instructions, 40 MB memory).
    for r in [&open, &close, &liq] {
        assert!(r.instructions < 40_000_000, "{r:?}");
        assert!(r.mem_bytes < 20_000_000, "{r:?}");
        assert!(r.write_entries <= 12, "{r:?}");
    }
}
