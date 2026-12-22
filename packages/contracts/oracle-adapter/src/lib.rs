//! OrbitFX oracle adapter.
//!
//! Turns Reflector's SEP-40 feeds into one safe price per market:
//! - normalises every feed to 14 decimals (asset priced in USD),
//! - refuses stale prices and prices from the future,
//! - cross-checks a second feed (e.g. Reflector FX "EUR" vs the Stellar DEX price of EURC),
//! - closes FX and gold markets during the weekend FX shutdown,
//! - `quote_after(t)` returns the first oracle round strictly after `t`. The exchange uses it to
//!   fill an order at a price nobody could see when the order was placed (Reflector updates every
//!   300s, so filling at the visible price would let traders trade on a known move).
#![no_std]
use fx_math::sep40::{Asset, PriceData, Sep40Client};
use fx_math::{deviation_bps, normalize_price};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Env, Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AdapterError {
    UnknownMarket = 1,
    NoPrice = 2,
    Stale = 3,
    Deviation = 4,
    MarketClosed = 5,
    BadConfig = 6,
    NotYet = 7,
    Overflow = 8,
    FutureTimestamp = 9,
}

/// One price feed: a SEP-40 oracle contract and the asset key inside it.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Source {
    pub oracle: Address,
    pub asset: Asset,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MarketOracle {
    pub primary: Source,
    pub primary_decimals: u32,
    /// Optional second feed used only as a sanity check (empty or exactly one entry).
    /// A Vec rather than Option because Option<struct> fields don't round-trip in SDK testutils.
    pub check: Vec<Source>,
    pub check_decimals: u32,
    /// If true, a missing or stale check feed blocks trading (fail closed).
    pub strict_check: bool,
    pub max_age: u64,
    pub max_deviation_bps: u32,
    /// FX and gold: closed Friday 21:00 UTC to Sunday 21:00 UTC.
    pub fx_hours: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Quote {
    /// Asset price in USD with 14 decimals.
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
enum Key {
    Admin,
    Market(Symbol),
}

#[contractevent(topics = ["market_set"])]
pub struct MarketSet {
    #[topic]
    pub market: Symbol,
}

/// Allowed clock skew between the oracle round time and the ledger close time.
const FUTURE_SKEW: u64 = 60;
const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND: u32 = 518_400; // ~30 days

#[contract]
pub struct OracleAdapter;

#[contractimpl]
impl OracleAdapter {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&Key::Admin).unwrap()
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&Key::Admin, &new_admin);
    }

    /// Add or replace a market's price configuration. Decimals are read from the feeds once here.
    pub fn set_market(env: Env, market: Symbol, primary: Source, check: Vec<Source>, strict_check: bool, max_age: u64, max_deviation_bps: u32, fx_hours: bool) {
        Self::admin(env.clone()).require_auth();
        if check.len() > 1 || max_age == 0 || max_age > 3_600 || max_deviation_bps == 0 || max_deviation_bps > 2_000 {
            panic_with_error!(&env, AdapterError::BadConfig);
        }
        let primary_decimals = Sep40Client::new(&env, &primary.oracle).decimals();
        let check_decimals = match check.get(0) {
            Some(c) => Sep40Client::new(&env, &c.oracle).decimals(),
            None => 0,
        };
        if primary_decimals > 18 || check_decimals > 18 {
            panic_with_error!(&env, AdapterError::BadConfig);
        }
        let cfg = MarketOracle { primary, primary_decimals, check, check_decimals, strict_check, max_age, max_deviation_bps, fx_hours };
        let key = Key::Market(market.clone());
        env.storage().persistent().set(&key, &cfg);
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        MarketSet { market }.publish(&env);
    }

    pub fn market(env: Env, market: Symbol) -> MarketOracle {
        Self::load(&env, &market)
    }

    /// True when the market is open at the current ledger time.
    pub fn is_open(env: Env, market: Symbol) -> bool {
        let cfg = Self::load(&env, &market);
        !cfg.fx_hours || !fx_weekend(env.ledger().timestamp())
    }

    /// Latest safe price. Used for liquidations, PnL display and vault valuation.
    pub fn quote(env: Env, market: Symbol) -> Quote {
        let cfg = Self::load(&env, &market);
        let pd = Sep40Client::new(&env, &cfg.primary.oracle)
            .lastprice(&cfg.primary.asset)
            .unwrap_or_else(|| panic_with_error!(&env, AdapterError::NoPrice));
        Self::validate(&env, &cfg, pd)
    }

    /// First oracle round strictly after `after`. Used to fill orders placed at time `after`.
    pub fn quote_after(env: Env, market: Symbol, after: u64) -> Quote {
        let cfg = Self::load(&env, &market);
        let feed = Sep40Client::new(&env, &cfg.primary.oracle);
        let res = feed.resolution() as u64;
        let pd = if res > 0 {
            let next_round = (after / res + 1) * res;
            feed.price(&cfg.primary.asset, &next_round)
        } else {
            None
        };
        let pd = match pd {
            Some(p) => p,
            None => {
                // Round not stored under the aligned key: fall back to the latest one if it is newer.
                let last = feed
                    .lastprice(&cfg.primary.asset)
                    .unwrap_or_else(|| panic_with_error!(&env, AdapterError::NoPrice));
                if last.timestamp <= after {
                    panic_with_error!(&env, AdapterError::NotYet);
                }
                last
            }
        };
        Self::validate(&env, &cfg, pd)
    }
}

impl OracleAdapter {
    fn load(env: &Env, market: &Symbol) -> MarketOracle {
        let key = Key::Market(market.clone());
        match env.storage().persistent().get::<Key, MarketOracle>(&key) {
            Some(c) => {
                env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
                c
            }
            None => panic_with_error!(env, AdapterError::UnknownMarket),
        }
    }

    fn validate(env: &Env, cfg: &MarketOracle, pd: PriceData) -> Quote {
        let now = env.ledger().timestamp();
        if cfg.fx_hours && fx_weekend(now) {
            panic_with_error!(env, AdapterError::MarketClosed);
        }
        if pd.timestamp > now + FUTURE_SKEW {
            panic_with_error!(env, AdapterError::FutureTimestamp);
        }
        if now.saturating_sub(pd.timestamp) > cfg.max_age {
            panic_with_error!(env, AdapterError::Stale);
        }
        if pd.price <= 0 {
            panic_with_error!(env, AdapterError::NoPrice);
        }
        let price = normalize_price(pd.price, cfg.primary_decimals)
            .unwrap_or_else(|| panic_with_error!(env, AdapterError::Overflow));
        if price <= 0 {
            panic_with_error!(env, AdapterError::NoPrice);
        }

        if let Some(check) = cfg.check.get(0) {
            let c = Sep40Client::new(env, &check.oracle).lastprice(&check.asset);
            let fresh = c
                .as_ref()
                .map(|c| c.price > 0 && c.timestamp <= now + FUTURE_SKEW && now.saturating_sub(c.timestamp) <= cfg.max_age)
                .unwrap_or(false);
            if fresh {
                let cp = normalize_price(c.unwrap().price, cfg.check_decimals)
                    .unwrap_or_else(|| panic_with_error!(env, AdapterError::Overflow));
                let dev = deviation_bps(price, cp).unwrap_or_else(|| panic_with_error!(env, AdapterError::Deviation));
                if dev > cfg.max_deviation_bps as i128 {
                    panic_with_error!(env, AdapterError::Deviation);
                }
            } else if cfg.strict_check {
                panic_with_error!(env, AdapterError::Stale);
            }
        }
        Quote { price, timestamp: pd.timestamp }
    }
}

/// FX weekend: Friday 21:00 UTC to Sunday 21:00 UTC. 1970-01-01 was a Thursday.
pub fn fx_weekend(ts: u64) -> bool {
    let day = (ts / 86_400 + 4) % 7; // 0 = Sunday ... 5 = Friday, 6 = Saturday
    let hour = (ts % 86_400) / 3_600;
    matches!((day, hour), (5, 21..=23) | (6, _) | (0, 0..=20))
}

#[cfg(test)]
mod test;
