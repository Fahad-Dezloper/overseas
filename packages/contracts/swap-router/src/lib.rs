//! Overseas swap router.
//!
//! Swaps between USDC and a listed token through Soroswap and Aquarius, optionally splitting one
//! order across both. The caller picks the route off-chain; the contract makes a bad one harmless:
//! - the user receives at least `min_out` in total, or the whole transaction reverts,
//! - the result may not be worth less than the oracle price minus the token's `max_gap_bps`,
//! - output is measured from the router's own token balance, never from what a venue reports,
//! - venue addresses are fixed at deployment, so a route cannot point at a look-alike contract,
//! - nothing stays in the router: input it could not spend reverts the swap.
//!
//! The oracle can be unavailable (stale feed, FX weekend, token without a feed). Then the swap is
//! refused unless the caller passed `allow_unchecked`; `min_out` still applies and the event says so.
//!
//! A classic account that does not hold the output asset yet gets its trustline in the same call
//! (CAP-73), so a first swap needs one signature.
//!
//! Admin powers: list or delist tokens and pause. The admin cannot move user funds, change venues or
//! upgrade the contract.
#![no_std]
mod venues;

use fx_math::{bps_of, mul_div, Round, BPS, PRICE_SCALE};
use soroban_sdk::auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient, vec, Address, Env, IntoVal,
    Symbol, Vec,
};
use venues::{AdapterClient, AquaHop, AquariusClient, SoroswapClient, TrustClient};

/// Codes start at 900: Aquarius uses 1xx, 2xx and 2xxx, the exchange 1xx, the oracle adapter 1-9.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RouterError {
    Paused = 900,
    Expired = 901,
    BadAmount = 902,
    BadRoute = 903,
    TokenNotListed = 904,
    BadConfig = 905,
    BelowMinimum = 906,
    BelowOracle = 907,
    OracleUnavailable = 908,
    InputNotSpent = 909,
    Overflow = 910,
}

/// Part of an order sent to one venue.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Leg {
    /// Amount in, token path from input to output.
    Soroswap(i128, Vec<Address>),
    /// Amount in, pool hops ending at the output token.
    Aquarius(i128, Vec<AquaHop>),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TokenConfig {
    /// Oracle adapter market that prices one whole token in USD. None: there is no feed.
    pub market: Option<Symbol>,
    /// How far below the oracle value a swap may settle.
    pub max_gap_bps: u32,
    pub decimals: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Config {
    pub admin: Address,
    pub usdc: Address,
    pub adapter: Address,
    pub soroswap: Address,
    pub aquarius: Address,
    pub paused: bool,
}

/// What one leg actually delivered.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fill {
    pub venue: Symbol,
    pub amount_in: i128,
    pub amount_out: i128,
}

#[contracttype]
enum Key {
    Config,
    Token(Address),
}

#[contractevent(topics = ["swap"])]
pub struct Swapped {
    #[topic]
    pub user: Address,
    #[topic]
    pub token_in: Address,
    #[topic]
    pub token_out: Address,
    pub amount_in: i128,
    pub amount_out: i128,
    pub min_out: i128,
    /// Oracle price used for the check, 14 decimals; 0 when the swap was not checked.
    pub oracle_price: i128,
    pub fills: Vec<Fill>,
}

#[contractevent(topics = ["token_set"])]
pub struct TokenSet {
    #[topic]
    pub token: Address,
    pub listed: bool,
}

#[contractevent(topics = ["paused"])]
pub struct PausedSet {
    pub paused: bool,
}

const USDC_DECIMALS: u32 = 7;
const MAX_LEGS: u32 = 4;
const MAX_HOPS: u32 = 4;
const MAX_GAP_BPS: u32 = 1_000;
const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND: u32 = 518_400; // ~30 days

#[contract]
pub struct SwapRouter;

#[contractimpl]
impl SwapRouter {
    pub fn __constructor(env: Env, admin: Address, usdc: Address, adapter: Address, soroswap: Address, aquarius: Address) {
        if TokenClient::new(&env, &usdc).decimals() != USDC_DECIMALS {
            panic_with_error!(&env, RouterError::BadConfig);
        }
        env.storage().instance().set(&Key::Config, &Config { admin, usdc, adapter, soroswap, aquarius, paused: false });
    }

    pub fn config(env: Env) -> Config {
        env.storage().instance().get(&Key::Config).unwrap()
    }

    pub fn token(env: Env, token: Address) -> Option<TokenConfig> {
        env.storage().persistent().get(&Key::Token(token))
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        let mut cfg = Self::admin_config(&env);
        new_admin.require_auth();
        cfg.admin = new_admin;
        env.storage().instance().set(&Key::Config, &cfg);
    }

    pub fn set_paused(env: Env, paused: bool) {
        let mut cfg = Self::admin_config(&env);
        cfg.paused = paused;
        env.storage().instance().set(&Key::Config, &cfg);
        PausedSet { paused }.publish(&env);
    }

    pub fn set_token(env: Env, token: Address, market: Option<Symbol>, max_gap_bps: u32) {
        let cfg = Self::admin_config(&env);
        let decimals = TokenClient::new(&env, &token).decimals();
        if token == cfg.usdc || max_gap_bps == 0 || max_gap_bps > MAX_GAP_BPS || decimals > 18 {
            panic_with_error!(&env, RouterError::BadConfig);
        }
        let key = Key::Token(token.clone());
        env.storage().persistent().set(&key, &TokenConfig { market, max_gap_bps, decimals });
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        TokenSet { token, listed: true }.publish(&env);
    }

    pub fn remove_token(env: Env, token: Address) {
        Self::admin_config(&env);
        env.storage().persistent().remove(&Key::Token(token.clone()));
        TokenSet { token, listed: false }.publish(&env);
    }

    /// Swap exactly `amount_in` of `token_in`. One side must be USDC. Returns the amount received.
    pub fn swap(
        env: Env,
        user: Address,
        token_in: Address,
        token_out: Address,
        amount_in: i128,
        min_out: i128,
        legs: Vec<Leg>,
        deadline: u64,
        allow_unchecked: bool,
    ) -> i128 {
        user.require_auth();
        let cfg = Self::config(env.clone());
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        if cfg.paused {
            panic_with_error!(&env, RouterError::Paused);
        }
        if env.ledger().timestamp() > deadline {
            panic_with_error!(&env, RouterError::Expired);
        }
        if amount_in <= 0 || min_out <= 0 {
            panic_with_error!(&env, RouterError::BadAmount);
        }
        let buying = token_in == cfg.usdc;
        if token_in == token_out || (!buying && token_out != cfg.usdc) {
            panic_with_error!(&env, RouterError::BadRoute);
        }
        let listed = if buying { &token_out } else { &token_in };
        let key = Key::Token(listed.clone());
        let tcfg: TokenConfig =
            env.storage().persistent().get(&key).unwrap_or_else(|| panic_with_error!(&env, RouterError::TokenNotListed));
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        Self::check_legs(&env, &legs, &token_in, &token_out, amount_in);

        // Read the oracle first, so a venue call cannot influence it.
        let price = match &tcfg.market {
            Some(m) => match AdapterClient::new(&env, &cfg.adapter).try_quote(m) {
                Ok(Ok(q)) => q.price,
                _ => 0,
            },
            None => 0,
        };
        if price <= 0 && !allow_unchecked {
            panic_with_error!(&env, RouterError::OracleUnavailable);
        }

        // Tokens that are not Stellar assets have no `trust`, so a failure is ignored here. If a
        // trustline really is missing, the final transfer fails and everything reverts.
        let _ = TrustClient::new(&env, &token_out).try_trust(&user);

        let me = env.current_contract_address();
        let input = TokenClient::new(&env, &token_in);
        let output = TokenClient::new(&env, &token_out);
        let in_before = input.balance(&me);
        let out_before = output.balance(&me);
        input.transfer(&user, &me, &amount_in);

        let mut fills = Vec::new(&env);
        let mut held = out_before;
        for leg in legs.iter() {
            let (venue, amount) = Self::execute(&env, &cfg, &me, &token_in, leg, deadline);
            let now = output.balance(&me);
            fills.push_back(Fill { venue, amount_in: amount, amount_out: now - held });
            held = now;
        }
        if input.balance(&me) != in_before {
            panic_with_error!(&env, RouterError::InputNotSpent);
        }
        let amount_out = held - out_before;
        if amount_out < min_out {
            panic_with_error!(&env, RouterError::BelowMinimum);
        }
        if price > 0 {
            let (paid, received) = if buying {
                (amount_in, Self::usdc_value(&env, amount_out, price, tcfg.decimals))
            } else {
                (Self::usdc_value(&env, amount_in, price, tcfg.decimals), amount_out)
            };
            let floor =
                bps_of(paid, BPS - tcfg.max_gap_bps as i128, Round::Up).unwrap_or_else(|| panic_with_error!(&env, RouterError::Overflow));
            if received < floor {
                panic_with_error!(&env, RouterError::BelowOracle);
            }
        }
        output.transfer(&me, &user, &amount_out);
        Swapped { user, token_in, token_out, amount_in, amount_out, min_out, oracle_price: price.max(0), fills }.publish(&env);
        amount_out
    }
}

impl SwapRouter {
    fn admin_config(env: &Env) -> Config {
        let cfg = Self::config(env.clone());
        cfg.admin.require_auth();
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        cfg
    }

    /// Legs must add up to `amount_in`, and each must start at `token_in` and end at `token_out`:
    /// a leg ending elsewhere would strand tokens in the router.
    fn check_legs(env: &Env, legs: &Vec<Leg>, token_in: &Address, token_out: &Address, amount_in: i128) {
        let bad = || -> ! { panic_with_error!(env, RouterError::BadRoute) };
        if legs.is_empty() || legs.len() > MAX_LEGS {
            bad();
        }
        let mut total = 0i128;
        for leg in legs.iter() {
            let amount = match leg {
                Leg::Soroswap(amount, path) => {
                    if path.len() < 2
                        || path.len() > MAX_HOPS + 1
                        || path.first().as_ref() != Some(token_in)
                        || path.last().as_ref() != Some(token_out)
                    {
                        bad();
                    }
                    amount
                }
                Leg::Aquarius(amount, hops) => {
                    let first_has_input = hops.first().is_some_and(|h| h.0.contains(token_in));
                    if hops.len() > MAX_HOPS || !first_has_input || hops.last().map(|h| h.2).as_ref() != Some(token_out) {
                        bad();
                    }
                    amount
                }
            };
            if amount <= 0 {
                panic_with_error!(env, RouterError::BadAmount);
            }
            total = total.checked_add(amount).unwrap_or_else(|| panic_with_error!(env, RouterError::Overflow));
        }
        if total != amount_in {
            panic_with_error!(env, RouterError::BadAmount);
        }
    }

    /// Run one leg. The only thing the venue may do with the router's authority is the one input
    /// transfer approved here. Minimums are 0 because `swap` enforces them on the total.
    fn execute(env: &Env, cfg: &Config, me: &Address, token_in: &Address, leg: Leg, deadline: u64) -> (Symbol, i128) {
        match leg {
            Leg::Soroswap(amount, path) => {
                let router = SoroswapClient::new(env, &cfg.soroswap);
                let pair = router.router_pair_for(&path.get_unchecked(0), &path.get_unchecked(1));
                Self::approve_transfer(env, me, token_in, &pair, amount);
                router.swap_exact_tokens_for_tokens(&amount, &0, &path, me, &deadline);
                (Symbol::new(env, "soroswap"), amount)
            }
            Leg::Aquarius(amount, hops) => {
                Self::approve_transfer(env, me, token_in, &cfg.aquarius, amount);
                AquariusClient::new(env, &cfg.aquarius).swap_chained(me, &hops, token_in, &(amount as u128), &0);
                (Symbol::new(env, "aquarius"), amount)
            }
        }
    }

    fn approve_transfer(env: &Env, from: &Address, token: &Address, to: &Address, amount: i128) {
        env.authorize_as_current_contract(vec![
            env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: token.clone(),
                    fn_name: Symbol::new(env, "transfer"),
                    args: (from, to, amount).into_val(env),
                },
                sub_invocations: vec![env],
            }),
        ]);
    }

    /// Value of `amount` base units of a token in USDC base units, taking 1 USDC as 1 USD.
    fn usdc_value(env: &Env, amount: i128, price: i128, decimals: u32) -> i128 {
        let scaled = if decimals >= USDC_DECIMALS {
            mul_div(amount, price, PRICE_SCALE * 10i128.pow(decimals - USDC_DECIMALS), Round::Down)
        } else {
            amount.checked_mul(10i128.pow(USDC_DECIMALS - decimals)).and_then(|a| mul_div(a, price, PRICE_SCALE, Round::Down))
        };
        scaled.unwrap_or_else(|| panic_with_error!(env, RouterError::Overflow))
    }
}

#[cfg(test)]
mod test;
