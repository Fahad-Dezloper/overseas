//! A SEP-40 oracle with Reflector's interface whose prices are written by an admin.
//!
//! Two uses:
//! 1. Unit tests of the adapter and exchange (we control every price and timestamp).
//! 2. Testnet demo: the price relayer (apps/keeper) copies live Reflector MAINNET prices into this
//!    contract every round, so testnet trading uses real market prices.
#![no_std]
use fx_math::sep40::{Asset, PriceData};
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Env, Vec};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum OracleError {
    NonPositivePrice = 1,
    TimestampNotIncreasing = 2,
}

#[contracttype]
enum Key {
    Admin,
    Base,
    Decimals,
    Resolution,
    Assets,
    Last(Asset),
    At(Asset, u64),
}

const TTL_THRESHOLD: u32 = 17_280; // ~1 day of ledgers
const TTL_EXTEND: u32 = 120_960; // ~7 days

#[contract]
pub struct TestOracle;

#[contractimpl]
impl TestOracle {
    pub fn __constructor(env: Env, admin: Address, base: Asset, decimals: u32, resolution: u32) {
        let s = env.storage().instance();
        s.set(&Key::Admin, &admin);
        s.set(&Key::Base, &base);
        s.set(&Key::Decimals, &decimals);
        s.set(&Key::Resolution, &resolution);
        s.set(&Key::Assets, &Vec::<Asset>::new(&env));
    }

    /// Write one price per asset for a round. Timestamps must strictly increase per asset.
    pub fn set_prices(env: Env, updates: Vec<(Asset, i128)>, timestamp: u64) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        let mut assets: Vec<Asset> = env.storage().instance().get(&Key::Assets).unwrap();
        for (asset, price) in updates.iter() {
            if price <= 0 {
                panic_with_error!(&env, OracleError::NonPositivePrice);
            }
            let p = env.storage().persistent();
            if let Some(prev) = p.get::<Key, PriceData>(&Key::Last(asset.clone())) {
                if timestamp <= prev.timestamp {
                    panic_with_error!(&env, OracleError::TimestampNotIncreasing);
                }
            } else {
                assets.push_back(asset.clone());
            }
            let pd = PriceData { price, timestamp };
            let last = Key::Last(asset.clone());
            let at = Key::At(asset.clone(), timestamp);
            p.set(&last, &pd);
            p.set(&at, &pd);
            p.extend_ttl(&last, TTL_THRESHOLD, TTL_EXTEND);
            p.extend_ttl(&at, TTL_THRESHOLD, TTL_EXTEND);
        }
        env.storage().instance().set(&Key::Assets, &assets);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    // ---- SEP-40 read interface (same names and types as Reflector) ----
    pub fn base(env: Env) -> Asset {
        env.storage().instance().get(&Key::Base).unwrap()
    }
    pub fn assets(env: Env) -> Vec<Asset> {
        env.storage().instance().get(&Key::Assets).unwrap()
    }
    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&Key::Decimals).unwrap()
    }
    pub fn resolution(env: Env) -> u32 {
        env.storage().instance().get(&Key::Resolution).unwrap()
    }
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        env.storage().persistent().get(&Key::Last(asset))
    }
    pub fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData> {
        env.storage().persistent().get(&Key::At(asset, timestamp))
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{symbol_short, testutils::Address as _, vec, Env};

    #[test]
    fn writes_and_reads() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(TestOracle, (admin, Asset::Other(symbol_short!("USD")), 14u32, 300u32));
        let c = TestOracleClient::new(&env, &id);
        let eur = Asset::Other(symbol_short!("EUR"));
        c.set_prices(&vec![&env, (eur.clone(), 108_000_000_000_000i128)], &1000);
        assert_eq!(c.lastprice(&eur).unwrap().price, 108_000_000_000_000);
        assert_eq!(c.price(&eur, &1000).unwrap().timestamp, 1000);
        assert_eq!(c.assets().len(), 1);
        assert_eq!(c.decimals(), 14);
        assert!(c.price(&eur, &999).is_none());
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #2)")]
    fn rejects_old_timestamp() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(TestOracle, (admin, Asset::Other(symbol_short!("USD")), 14u32, 300u32));
        let c = TestOracleClient::new(&env, &id);
        let eur = Asset::Other(symbol_short!("EUR"));
        c.set_prices(&vec![&env, (eur.clone(), 1)], &1000);
        c.set_prices(&vec![&env, (eur, 1)], &1000);
    }

    #[test]
    #[should_panic(expected = "Error(Contract, #1)")]
    fn rejects_zero_price() {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(TestOracle, (admin, Asset::Other(symbol_short!("USD")), 14u32, 300u32));
        let c = TestOracleClient::new(&env, &id);
        c.set_prices(&vec![&env, (Asset::Other(symbol_short!("EUR")), 0)], &1000);
    }
}
