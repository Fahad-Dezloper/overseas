//! Client for the OrbitFX oracle adapter.
//!
//! Declared as an interface instead of importing the adapter crate: linking another contract crate
//! would also link its exported entry points into this contract's WASM.
use soroban_sdk::{contractclient, contracttype, Env, Symbol};

/// Asset price in USD with 14 decimals, and the oracle round it came from.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Quote {
    pub price: i128,
    pub timestamp: u64,
}

#[allow(dead_code)]
#[contractclient(name = "AdapterClient")]
pub trait Adapter {
    fn is_open(env: Env, market: Symbol) -> bool;
    fn quote(env: Env, market: Symbol) -> Quote;
    fn quote_after(env: Env, market: Symbol, after: u64) -> Quote;
}
