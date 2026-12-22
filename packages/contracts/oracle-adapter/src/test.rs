extern crate std;
use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    vec, Address, Env,
};
use test_oracle::{TestOracle, TestOracleClient};

const P14: i128 = 100_000_000_000_000;
// 2026-12-22 (Tuesday) 10:40:00 UTC — the live Reflector round seen on mainnet.
const TUE: u64 = 1_797_936_000;

struct T<'a> {
    env: Env,
    fx: TestOracleClient<'a>,
    dex: TestOracleClient<'a>,
    ad: OracleAdapterClient<'a>,
}

fn setup() -> T<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(TUE);
    let admin = Address::generate(&env);
    let usd = Asset::Other(symbol_short!("USD"));
    let fx_id = env.register(TestOracle, (admin.clone(), usd.clone(), 14u32, 300u32));
    let dex_id = env.register(TestOracle, (admin.clone(), usd, 7u32, 300u32)); // different decimals on purpose
    let ad_id = env.register(OracleAdapter, (admin,));
    let t = T {
        fx: TestOracleClient::new(&env, &fx_id),
        dex: TestOracleClient::new(&env, &dex_id),
        ad: OracleAdapterClient::new(&env, &ad_id),
        env,
    };
    t
}

fn eur() -> Asset {
    Asset::Other(symbol_short!("EUR"))
}

fn eurc(env: &Env) -> Asset {
    Asset::Stellar(Address::generate(env))
}

fn add_eur(t: &T, strict: bool) -> Asset {
    let tok = eurc(&t.env);
    t.ad.set_market(
        &symbol_short!("EUR"),
        &Source { oracle: t.fx.address.clone(), asset: eur() },
        &vec![&t.env, Source { oracle: t.dex.address.clone(), asset: tok.clone() }],
        &strict,
        &900,
        &100, // 1%
        &true,
    );
    tok
}

#[test]
fn fresh_price_normalised() {
    let t = setup();
    let tok = add_eur(&t, false);
    t.fx.set_prices(&vec![&t.env, (eur(), 108 * P14 / 100)], &(TUE - 300));
    t.dex.set_prices(&vec![&t.env, (tok, 1_0810000i128)], &(TUE - 300)); // 1.081 at 7 decimals
    let q = t.ad.quote(&symbol_short!("EUR"));
    assert_eq!(q.price, 108 * P14 / 100);
    assert_eq!(q.timestamp, TUE - 300);
    let cfg = t.ad.market(&symbol_short!("EUR"));
    assert_eq!(cfg.primary_decimals, 14);
    assert_eq!(cfg.check_decimals, 7);
}

#[test]
fn stale_price_rejected() {
    let t = setup();
    add_eur(&t, false);
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &(TUE - 901));
    assert_eq!(t.ad.try_quote(&symbol_short!("EUR")).err().unwrap().unwrap(), AdapterError::Stale.into());
}

#[test]
fn future_price_rejected() {
    let t = setup();
    add_eur(&t, false);
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &(TUE + 61));
    assert_eq!(t.ad.try_quote(&symbol_short!("EUR")).err().unwrap().unwrap(), AdapterError::FutureTimestamp.into());
}

#[test]
fn deviation_between_feeds_rejected() {
    let t = setup();
    let tok = add_eur(&t, false);
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &TUE);
    t.dex.set_prices(&vec![&t.env, (tok, 1_0200000i128)], &TUE); // 2% away, limit 1%
    assert_eq!(t.ad.try_quote(&symbol_short!("EUR")).err().unwrap().unwrap(), AdapterError::Deviation.into());
}

#[test]
fn missing_check_feed_lenient_vs_strict() {
    let t = setup();
    add_eur(&t, false);
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &TUE);
    assert_eq!(t.ad.quote(&symbol_short!("EUR")).price, P14); // lenient: check feed absent is OK

    let t2 = setup();
    add_eur(&t2, true);
    t2.fx.set_prices(&vec![&t2.env, (eur(), P14)], &TUE);
    assert_eq!(t2.ad.try_quote(&symbol_short!("EUR")).err().unwrap().unwrap(), AdapterError::Stale.into());
}

#[test]
fn weekend_closes_fx_markets() {
    let t = setup();
    add_eur(&t, false);
    // Saturday 2026-12-26 12:00 UTC
    let sat = TUE + 4 * 86_400 + 4_800;
    t.env.ledger().set_timestamp(sat);
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &sat);
    assert!(!t.ad.is_open(&symbol_short!("EUR")));
    assert_eq!(t.ad.try_quote(&symbol_short!("EUR")).err().unwrap().unwrap(), AdapterError::MarketClosed.into());
}

#[test]
fn fx_weekend_boundaries() {
    // Friday 2026-12-25 = TUE + 3 days. Midnight of that Friday:
    let fri0 = (TUE / 86_400 + 3) * 86_400;
    assert!(!fx_weekend(fri0 + 20 * 3_600 + 3_599)); // Fri 20:59:59 open
    assert!(fx_weekend(fri0 + 21 * 3_600)); // Fri 21:00 closed
    assert!(fx_weekend(fri0 + 86_400 + 12 * 3_600)); // Sat noon closed
    assert!(fx_weekend(fri0 + 2 * 86_400 + 20 * 3_600 + 3_599)); // Sun 20:59:59 closed
    assert!(!fx_weekend(fri0 + 2 * 86_400 + 21 * 3_600)); // Sun 21:00 open
    assert!(!fx_weekend(TUE)); // Tuesday open
}

#[test]
fn crypto_market_ignores_weekend() {
    let t = setup();
    let xlm = Asset::Other(symbol_short!("XLM"));
    t.ad.set_market(
        &symbol_short!("XLM"),
        &Source { oracle: t.fx.address.clone(), asset: xlm.clone() },
        &vec![&t.env],
        &false,
        &900,
        &100,
        &false,
    );
    let sat = TUE + 4 * 86_400;
    t.env.ledger().set_timestamp(sat);
    t.fx.set_prices(&vec![&t.env, (xlm, 25 * P14 / 100)], &sat);
    assert!(t.ad.is_open(&symbol_short!("XLM")));
    assert_eq!(t.ad.quote(&symbol_short!("XLM")).price, 25 * P14 / 100);
}

#[test]
fn quote_after_uses_next_round_not_visible_one() {
    let t = setup();
    add_eur(&t, false);
    let r0 = TUE - 600; // visible round when order is placed
    t.fx.set_prices(&vec![&t.env, (eur(), P14)], &r0);
    let placed = r0 + 10;
    // No newer round yet -> NotYet
    assert_eq!(t.ad.try_quote_after(&symbol_short!("EUR"), &placed).err().unwrap().unwrap(), AdapterError::NotYet.into());
    // Next two rounds arrive; fill must use the FIRST one after the order, not the latest.
    t.fx.set_prices(&vec![&t.env, (eur(), 101 * P14 / 100)], &(r0 + 300));
    t.fx.set_prices(&vec![&t.env, (eur(), 105 * P14 / 100)], &(r0 + 600));
    let q = t.ad.quote_after(&symbol_short!("EUR"), &placed);
    assert_eq!(q.timestamp, r0 + 300);
    assert_eq!(q.price, 101 * P14 / 100);
}

#[test]
fn unknown_market_and_bad_config() {
    let t = setup();
    assert_eq!(t.ad.try_quote(&symbol_short!("GBP")).err().unwrap().unwrap(), AdapterError::UnknownMarket.into());
    let r = t.ad.try_set_market(
        &symbol_short!("EUR"),
        &Source { oracle: t.fx.address.clone(), asset: eur() },
        &vec![&t.env],
        &false,
        &0,
        &100,
        &true,
    );
    assert_eq!(r.err().unwrap().unwrap(), AdapterError::BadConfig.into());
}

#[test]
#[should_panic]
fn only_admin_can_set_market() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let usd = Asset::Other(symbol_short!("USD"));
    let fx_id = env.register(TestOracle, (admin.clone(), usd, 14u32, 300u32));
    let ad_id = env.register(OracleAdapter, (admin,));
    let ad = OracleAdapterClient::new(&env, &ad_id);
    // no mock_all_auths -> admin auth missing -> panics
    ad.set_market(&symbol_short!("EUR"), &Source { oracle: fx_id, asset: eur() }, &vec![&env], &false, &900, &100, &true);
}
