//! Interfaces of the contracts the router calls. Only the functions used here are declared.
use soroban_sdk::{contractclient, contracttype, Address, BytesN, Env, Symbol, Vec};

#[allow(dead_code)]
#[contractclient(name = "SoroswapClient")]
pub trait Soroswap {
    fn router_pair_for(env: Env, token_a: Address, token_b: Address) -> Address;
    /// Pulls `amount_in` from `to` into the first pair and sends the output to `to`.
    fn swap_exact_tokens_for_tokens(
        env: Env,
        amount_in: i128,
        amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
}

/// One Aquarius hop: the pool's sorted tokens, the pool hash, and the token to receive.
pub type AquaHop = (Vec<Address>, BytesN<32>, Address);

#[allow(dead_code)]
#[contractclient(name = "AquariusClient")]
pub trait Aquarius {
    /// Pulls `in_amount` from `user` into the router and sends the output to `user`.
    fn swap_chained(env: Env, user: Address, swaps_chain: Vec<AquaHop>, token_in: Address, in_amount: u128, out_min: u128) -> u128;
}

/// Stellar Asset Contract function from CAP-73 (Protocol 26). Adds the holder's trustline if it is
/// missing; does nothing for contract addresses or when it already exists.
#[allow(dead_code)]
#[contractclient(name = "TrustClient")]
pub trait Trust {
    fn trust(env: Env, addr: Address);
}

/// Mirrors `oracle_adapter::Quote`.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Quote {
    pub price: i128,
    pub timestamp: u64,
}

#[allow(dead_code)]
#[contractclient(name = "AdapterClient")]
pub trait Adapter {
    fn quote(env: Env, market: Symbol) -> Quote;
}
