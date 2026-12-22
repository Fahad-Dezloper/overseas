extern crate std;
use super::*;
use fx_math::sep40::Asset;
use oracle_adapter::{OracleAdapter, OracleAdapterClient, Source};
use soroban_sdk::testutils::{Address as _, Events as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::token::StellarAssetClient;
use soroban_sdk::{symbol_short, BytesN};
use test_oracle::{TestOracle, TestOracleClient};

const TUE: u64 = 1_797_936_000; // Tuesday 2026-12-22 10:40 UTC
const SAT: u64 = TUE + 4 * 86_400;
const ONE: i128 = 10_000_000;
const P14: i128 = 100_000_000_000_000;

/// Stands in for both venues. Pulls input with the caller's authority exactly like the real ones
/// (Soroswap into the pair, Aquarius into its router) and pays `rate_bps` of the input amount.
#[contract]
pub struct Venue;

#[contracttype]
#[derive(Clone, Copy, PartialEq)]
pub enum Mode {
    Honest,
    /// Takes the input, reports a full fill, pays nothing.
    Lie,
    /// Pulls nothing and pays nothing.
    Skip,
    /// Pulls the input, then tries to pull it a second time.
    Greedy,
}

#[contractimpl]
impl Venue {
    pub fn __constructor(env: Env, rate_bps: i128) {
        env.storage().instance().set(&0u32, &rate_bps);
        env.storage().instance().set(&1u32, &Mode::Honest);
    }
    pub fn set_mode(env: Env, mode: Mode) {
        env.storage().instance().set(&1u32, &mode);
    }
    pub fn router_pair_for(env: Env, _token_a: Address, _token_b: Address) -> Address {
        env.current_contract_address()
    }
    pub fn swap_exact_tokens_for_tokens(
        env: Env,
        amount_in: i128,
        _amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        _deadline: u64,
    ) -> Vec<i128> {
        to.require_auth();
        let out = Self::fill(&env, &to, &path.first().unwrap(), &path.last().unwrap(), amount_in);
        vec![&env, amount_in, out]
    }
    pub fn swap_chained(env: Env, user: Address, swaps_chain: Vec<AquaHop>, token_in: Address, in_amount: u128, _out_min: u128) -> u128 {
        user.require_auth();
        Self::fill(&env, &user, &token_in, &swaps_chain.last().unwrap().2, in_amount as i128) as u128
    }
}

impl Venue {
    fn fill(env: &Env, user: &Address, token_in: &Address, token_out: &Address, amount: i128) -> i128 {
        let me = env.current_contract_address();
        let rate: i128 = env.storage().instance().get(&0u32).unwrap();
        let mode: Mode = env.storage().instance().get(&1u32).unwrap();
        let out = amount * rate / 10_000;
        if mode != Mode::Skip {
            TokenClient::new(env, token_in).transfer(user, &me, &amount);
        }
        if mode == Mode::Greedy {
            TokenClient::new(env, token_in).transfer(user, &me, &amount);
        }
        if mode == Mode::Honest || mode == Mode::Greedy {
            TokenClient::new(env, token_out).transfer(&me, user, &out);
        }
        out
    }
}

struct T<'a> {
    env: Env,
    user: Address,
    usdc: Address,
    eurc: Address,
    oracle: TestOracleClient<'a>,
    soroswap: VenueClient<'a>,
    aquarius: VenueClient<'a>,
    router: SwapRouterClient<'a>,
}

/// EUR = 1.07 USD. Soroswap pays 0.93 EURC per USDC (0.5% below oracle), Aquarius 0.925 (1% below).
fn setup() -> T<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(TUE);
    let admin = Address::generate(&env);
    let user = Address::generate(&env);
    let usdc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let eurc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let oracle = TestOracleClient::new(&env, &env.register(TestOracle, (admin.clone(), Asset::Other(symbol_short!("USD")), 14u32, 300u32)));
    let adapter = OracleAdapterClient::new(&env, &env.register(OracleAdapter, (admin.clone(),)));
    let eur = Asset::Other(symbol_short!("EUR"));
    adapter.set_market(
        &symbol_short!("EUR"),
        &Source { oracle: oracle.address.clone(), asset: eur.clone() },
        &vec![&env],
        &false,
        &900,
        &100,
        &true,
    );
    oracle.set_prices(&vec![&env, (eur, 107 * P14 / 100)], &TUE);
    let soroswap = VenueClient::new(&env, &env.register(Venue, (9_300i128,)));
    let aquarius = VenueClient::new(&env, &env.register(Venue, (9_250i128,)));
    let id = env.register(SwapRouter, (admin, usdc.clone(), adapter.address.clone(), soroswap.address.clone(), aquarius.address.clone()));
    let router = SwapRouterClient::new(&env, &id);
    router.set_token(&eurc, &Some(symbol_short!("EUR")), &300);
    for who in [&user, &soroswap.address, &aquarius.address] {
        StellarAssetClient::new(&env, &usdc).mint(who, &(10_000 * ONE));
        StellarAssetClient::new(&env, &eurc).mint(who, &(10_000 * ONE));
    }
    T { env, user, usdc, eurc, oracle, soroswap, aquarius, router }
}

impl T<'_> {
    fn soro(&self, amount: i128, a: &Address, b: &Address) -> Leg {
        Leg::Soroswap(amount, vec![&self.env, a.clone(), b.clone()])
    }
    fn aqua(&self, amount: i128, a: &Address, b: &Address) -> Leg {
        Leg::Aquarius(amount, vec![&self.env, (vec![&self.env, a.clone(), b.clone()], BytesN::from_array(&self.env, &[1; 32]), b.clone())])
    }
    fn balance(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.env, token).balance(who)
    }
    /// Buy EURC with only the user's own signature mocked, so the router has to authorise every
    /// venue transfer itself, as on a real network.
    fn buy(&self, amount: i128, min: i128, legs: &Vec<Leg>, unchecked: bool) -> Result<i128, RouterError> {
        self.swap(&self.usdc, &self.eurc, amount, min, legs, TUE * 2, unchecked)
    }
    fn swap(
        &self,
        a: &Address,
        b: &Address,
        amount: i128,
        min: i128,
        legs: &Vec<Leg>,
        deadline: u64,
        unchecked: bool,
    ) -> Result<i128, RouterError> {
        let args = (&self.user, a, b, amount, min, legs, deadline, unchecked).into_val(&self.env);
        let transfer = MockAuthInvoke {
            contract: a,
            fn_name: "transfer",
            args: (&self.user, &self.router.address, amount).into_val(&self.env),
            sub_invokes: &[],
        };
        let invoke = MockAuthInvoke { contract: &self.router.address, fn_name: "swap", args, sub_invokes: &[transfer] };
        let auths = [MockAuth { address: &self.user, invoke: &invoke }];
        match self.router.mock_auths(&auths).try_swap(&self.user, a, b, &amount, &min, legs, &deadline, &unchecked) {
            Ok(v) => Ok(v.unwrap()),
            Err(Ok(e)) => Err(RouterError::try_from(e).unwrap_or_else(|e| panic!("not a router error: {e:?}"))),
            Err(Err(e)) => panic!("host error: {e:?}"),
        }
    }
    /// A failed swap must leave every balance as it was.
    fn untouched(&self) {
        assert_eq!(self.balance(&self.usdc, &self.user), 10_000 * ONE);
        assert_eq!(self.balance(&self.eurc, &self.user), 10_000 * ONE);
        self.empty();
    }
    fn empty(&self) {
        assert_eq!(self.balance(&self.usdc, &self.router.address), 0);
        assert_eq!(self.balance(&self.eurc, &self.router.address), 0);
    }
}

#[test]
fn split_buy_pays_the_user_and_keeps_nothing() {
    let t = setup();
    let legs = vec![&t.env, t.soro(60 * ONE, &t.usdc, &t.eurc), t.aqua(40 * ONE, &t.usdc, &t.eurc)];
    let out = t.buy(100 * ONE, 92 * ONE, &legs, false).unwrap();
    assert!(!t.env.events().all().events().is_empty());
    assert_eq!(out, 928 * ONE / 10); // 60 * 0.93 + 40 * 0.925
    assert_eq!(t.balance(&t.eurc, &t.user), 10_000 * ONE + out);
    assert_eq!(t.balance(&t.usdc, &t.user), 9_900 * ONE);
    t.empty();
}

#[test]
fn sell_is_checked_against_the_oracle_too() {
    let t = setup();
    // 100 EURC is worth 107 USDC; the venue pays 93.
    let legs = vec![&t.env, t.soro(100 * ONE, &t.eurc, &t.usdc)];
    assert_eq!(t.swap(&t.eurc, &t.usdc, 100 * ONE, 1, &legs, TUE, false), Err(RouterError::BelowOracle));
    t.untouched();
    // At 0.95 USD per EUR the same fill is 2.1% below the oracle, inside the 3% limit.
    t.env.ledger().set_timestamp(TUE + 300);
    t.oracle.mock_all_auths().set_prices(&vec![&t.env, (Asset::Other(symbol_short!("EUR")), 95 * P14 / 100)], &(TUE + 300));
    assert_eq!(t.swap(&t.eurc, &t.usdc, 100 * ONE, 93 * ONE, &legs, TUE + 300, false), Ok(93 * ONE));
    t.empty();
}

#[test]
fn refuses_less_than_the_minimum() {
    let t = setup();
    let legs = vec![&t.env, t.soro(100 * ONE, &t.usdc, &t.eurc)];
    assert_eq!(t.buy(100 * ONE, 93 * ONE + 1, &legs, false), Err(RouterError::BelowMinimum));
    t.untouched();
    assert_eq!(t.buy(100 * ONE, 93 * ONE, &legs, false), Ok(93 * ONE));
}

#[test]
fn oracle_floor_protects_a_careless_minimum_even_when_unchecked_is_allowed() {
    let t = setup();
    // EUR at 1.00: 93 EURC for 100 USDC is 7% short. min_out = 1 would accept it.
    t.env.ledger().set_timestamp(TUE + 300);
    t.oracle.mock_all_auths().set_prices(&vec![&t.env, (Asset::Other(symbol_short!("EUR")), P14)], &(TUE + 300));
    let legs = vec![&t.env, t.soro(100 * ONE, &t.usdc, &t.eurc)];
    for unchecked in [false, true] {
        assert_eq!(t.buy(100 * ONE, 1, &legs, unchecked), Err(RouterError::BelowOracle));
    }
    t.untouched();
}

#[test]
fn oracle_outage_needs_explicit_consent() {
    for ts in [TUE + 901, SAT] {
        let t = setup();
        t.env.ledger().set_timestamp(ts);
        let legs = vec![&t.env, t.soro(100 * ONE, &t.usdc, &t.eurc)];
        assert_eq!(t.buy(100 * ONE, 93 * ONE, &legs, false), Err(RouterError::OracleUnavailable));
        t.untouched();
        assert_eq!(t.buy(100 * ONE, 93 * ONE, &legs, true), Ok(93 * ONE));
    }
}

#[test]
fn a_token_without_a_feed_needs_consent() {
    let t = setup();
    t.router.mock_all_auths().set_token(&t.eurc, &None, &300);
    let legs = vec![&t.env, t.aqua(100 * ONE, &t.usdc, &t.eurc)];
    assert_eq!(t.buy(100 * ONE, 1, &legs, false), Err(RouterError::OracleUnavailable));
    assert_eq!(t.buy(100 * ONE, 1, &legs, true), Ok(925 * ONE / 10));
}

#[test]
fn a_venue_that_lies_about_its_output_is_caught() {
    let t = setup();
    t.soroswap.set_mode(&Mode::Lie);
    let legs = vec![&t.env, t.soro(100 * ONE, &t.usdc, &t.eurc)];
    assert_eq!(t.buy(100 * ONE, 1, &legs, false), Err(RouterError::BelowMinimum));
    t.untouched();
}

#[test]
fn unspent_input_reverts() {
    let t = setup();
    t.aquarius.set_mode(&Mode::Skip);
    let legs = vec![&t.env, t.soro(50 * ONE, &t.usdc, &t.eurc), t.aqua(50 * ONE, &t.usdc, &t.eurc)];
    assert_eq!(t.buy(100 * ONE, 1, &legs, true), Err(RouterError::InputNotSpent));
    t.untouched();
}

#[test]
fn a_venue_cannot_pull_more_than_its_leg() {
    let t = setup();
    t.soroswap.set_mode(&Mode::Greedy);
    // The second leg's input is in the router while the first venue runs.
    let legs = vec![&t.env, t.soro(50 * ONE, &t.usdc, &t.eurc), t.aqua(50 * ONE, &t.usdc, &t.eurc)];
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| t.buy(100 * ONE, 1, &legs, true)));
    assert!(r.is_err(), "the second pull must fail authorisation");
    t.untouched();
}

#[test]
fn needs_the_users_signature() {
    let t = setup();
    let legs = vec![&t.env, t.soro(ONE, &t.usdc, &t.eurc)];
    let r = t.router.mock_auths(&[]).try_swap(&t.user, &t.usdc, &t.eurc, &ONE, &1, &legs, &TUE, &false);
    assert!(r.is_err());
    t.untouched();
}

#[test]
fn rejects_malformed_routes() {
    let t = setup();
    let other = Address::generate(&t.env);
    let good = t.soro(ONE, &t.usdc, &t.eurc);
    let cases = [
        (vec![&t.env], RouterError::BadRoute),
        (vec![&t.env, t.soro(ONE, &t.usdc, &other)], RouterError::BadRoute),
        (vec![&t.env, t.soro(ONE, &other, &t.eurc)], RouterError::BadRoute),
        (vec![&t.env, t.aqua(ONE, &t.usdc, &other)], RouterError::BadRoute),
        (vec![&t.env, t.aqua(ONE, &other, &t.eurc)], RouterError::BadRoute),
        (vec![&t.env, Leg::Aquarius(ONE, vec![&t.env])], RouterError::BadRoute),
        (vec![&t.env, Leg::Soroswap(ONE, vec![&t.env, t.usdc.clone()])], RouterError::BadRoute),
        (vec![&t.env, good.clone(), good.clone()], RouterError::BadAmount), // adds up to 2
        (vec![&t.env, t.soro(2 * ONE, &t.usdc, &t.eurc), t.soro(-ONE, &t.usdc, &t.eurc)], RouterError::BadAmount),
        (vec![&t.env, t.soro(i128::MAX, &t.usdc, &t.eurc), good], RouterError::Overflow),
    ];
    for (legs, err) in cases {
        assert_eq!(t.buy(ONE, 1, &legs, false), Err(err));
    }
    let same = vec![&t.env, t.soro(ONE, &t.usdc, &t.usdc)];
    assert_eq!(t.swap(&t.usdc, &t.usdc, ONE, 1, &same, TUE, false), Err(RouterError::BadRoute));
    t.untouched();
}

#[test]
fn rejects_bad_amounts_expiry_pause_and_unlisted_tokens() {
    let t = setup();
    let legs = vec![&t.env, t.soro(ONE, &t.usdc, &t.eurc)];
    assert_eq!(t.buy(ONE, 0, &legs, false), Err(RouterError::BadAmount));
    assert_eq!(t.buy(0, 1, &legs, false), Err(RouterError::BadAmount));
    assert_eq!(t.swap(&t.usdc, &t.eurc, ONE, 1, &legs, TUE - 1, false), Err(RouterError::Expired));
    t.router.mock_all_auths().set_paused(&true);
    assert_eq!(t.buy(ONE, 1, &legs, false), Err(RouterError::Paused));
    t.router.mock_all_auths().set_paused(&false);
    t.router.mock_all_auths().remove_token(&t.eurc);
    assert_eq!(t.buy(ONE, 1, &legs, false), Err(RouterError::TokenNotListed));
    t.untouched();
}

#[test]
fn only_the_admin_configures() {
    let t = setup();
    let r = t.router.mock_auths(&[]);
    assert!(r.try_set_paused(&true).is_err());
    assert!(r.try_set_token(&t.eurc, &None, &300).is_err());
    assert!(r.try_remove_token(&t.eurc).is_err());
    assert!(r.try_set_admin(&t.user).is_err());
    let admin = t.router.mock_all_auths();
    assert!(admin.try_set_token(&t.usdc, &None, &300).is_err());
    assert!(admin.try_set_token(&t.eurc, &None, &0).is_err());
    assert!(admin.try_set_token(&t.eurc, &None, &1_001).is_err());
}

#[test]
fn values_tokens_with_any_decimals() {
    let env = Env::default();
    let gold = 3_600 * P14;
    for (decimals, unit) in [(0, 1), (6, 1_000_000), (7, ONE), (18, 1_000_000_000_000_000_000)] {
        assert_eq!(SwapRouter::usdc_value(&env, unit, gold, decimals), 3_600 * ONE);
    }
}
