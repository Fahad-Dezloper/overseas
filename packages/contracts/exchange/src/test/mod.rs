//! Test harness: real test-oracle + oracle-adapter contracts and a Stellar Asset Contract as USDC.
#![allow(dead_code)] // shared harness; not every helper is used by every phase
extern crate std;

mod market;
mod vault;

use crate::{Exchange, ExchangeClient, MarketConfig};
use fx_math::sep40::Asset;
use oracle_adapter::{OracleAdapter, OracleAdapterClient, Source};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, Symbol,
};
use test_oracle::{TestOracle, TestOracleClient};

pub const P14: i128 = 100_000_000_000_000;
pub const USDC: i128 = 10_000_000;
/// 2026-12-22 (Tuesday) 10:40:00 UTC, aligned to a 300s oracle round.
pub const TUE: u64 = 1_797_936_000;
pub const ROUND: u64 = 300;

pub struct T {
    pub env: Env,
    pub admin: Address,
    pub usdc: TokenClient<'static>,
    pub usdc_admin: StellarAssetClient<'static>,
    pub oracle: TestOracleClient<'static>,
    pub adapter: OracleAdapterClient<'static>,
    pub ex: ExchangeClient<'static>,
}

pub fn eur() -> Symbol {
    symbol_short!("EUR")
}

pub fn xau() -> Symbol {
    symbol_short!("XAU")
}

pub fn xlm() -> Symbol {
    symbol_short!("XLM")
}

/// A sane market: 0.05% open/close fee, 0.5% maintenance, 0.25% liquidation fee, 1M OI caps,
/// no borrow or funding (tests that need them set them), 900% max profit.
pub fn market_cfg(max_leverage: u32) -> MarketConfig {
    MarketConfig {
        max_leverage,
        min_collateral: 10 * USDC,
        open_fee_bps: 5,
        close_fee_bps: 5,
        maintenance_margin_bps: 50,
        liquidation_fee_bps: 25,
        max_oi_long: 1_000_000 * USDC,
        max_oi_short: 1_000_000 * USDC,
        borrow_rate: 0,
        funding_factor: 0,
        max_profit_bps: 90_000,
        enabled: true,
    }
}

pub fn setup() -> T {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().disable_resource_limits();
    env.ledger().set_timestamp(TUE);
    let admin = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let usdc = TokenClient::new(&env, &sac.address());
    let usdc_admin = StellarAssetClient::new(&env, &sac.address());

    let oracle_id = env.register(TestOracle, (admin.clone(), Asset::Other(symbol_short!("USD")), 14u32, 300u32));
    let adapter_id = env.register(OracleAdapter, (admin.clone(),));
    let oracle = TestOracleClient::new(&env, &oracle_id);
    let adapter = OracleAdapterClient::new(&env, &adapter_id);
    for (m, fx_hours) in [(eur(), true), (xau(), true), (xlm(), false)] {
        adapter.set_market(
            &m,
            &Source { oracle: oracle_id.clone(), asset: Asset::Other(m.clone()) },
            &vec![&env],
            &false,
            &900,
            &100,
            &fx_hours,
        );
    }

    let ex_id = env.register(Exchange, (admin.clone(), sac.address(), adapter_id));
    let ex = ExchangeClient::new(&env, &ex_id);
    ex.set_market(&eur(), &market_cfg(25));
    ex.set_market(&xau(), &market_cfg(20));
    ex.set_market(&xlm(), &market_cfg(10));
    T { env, admin, usdc, usdc_admin, oracle, adapter, ex }
}

impl T {
    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    pub fn set_time(&self, ts: u64) {
        self.env.ledger().set_timestamp(ts);
    }

    pub fn advance(&self, secs: u64) {
        self.set_time(self.now() + secs);
    }

    /// Publish an oracle round for `market` at `ts`.
    pub fn price_at(&self, market: &Symbol, price: i128, ts: u64) {
        self.oracle.set_prices(&vec![&self.env, (Asset::Other(market.clone()), price)], &ts);
    }

    /// Publish a round at the current ledger time.
    pub fn price(&self, market: &Symbol, price: i128) {
        self.price_at(market, price, self.now());
    }

    /// Move to the next oracle round boundary and publish `price` there.
    pub fn next_round(&self, market: &Symbol, price: i128) {
        let next = (self.now() / ROUND + 1) * ROUND;
        self.set_time(next);
        self.price(market, price);
    }

    pub fn user(&self, usdc: i128) -> Address {
        let a = Address::generate(&self.env);
        if usdc > 0 {
            self.usdc_admin.mint(&a, &usdc);
        }
        a
    }

    pub fn lp(&self, amount: i128) -> Address {
        let a = self.user(amount);
        self.ex.deposit(&a, &amount);
        a
    }

    /// USDC held by the exchange must equal the sum of its accounting buckets.
    pub fn assert_conserved(&self) {
        let b = self.ex.balances();
        let held = self.usdc.balance(&self.ex.address);
        assert_eq!(held, b.vault_assets + b.collateral + b.escrow + b.protocol_fees, "USDC conservation broken: {b:?}");
        assert!(b.vault_assets >= 0 && b.collateral >= 0 && b.escrow >= 0 && b.protocol_fees >= 0 && b.reserved >= 0);
        assert!(b.vault_assets >= b.reserved, "vault below reserve: {b:?}");
    }
}
