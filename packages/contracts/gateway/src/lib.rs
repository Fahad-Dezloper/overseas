//! Overseas gateway: sends orders from Stellar to the user's own account on another chain.
//!
//! Each call burns USDC through Circle CCTP with an order attached. Circle attests the burn together
//! with the Stellar address that authorised it, and only that address can command its remote account.
//!
//! - The user signs once. The gateway approves and burns in the user's name and never holds funds.
//! - The gateway derives the remote account itself, so a tampered website cannot send the money elsewhere.
//!   It could still ask for a bad minimum price, which no contract can judge, so wallets show the amounts.
//! - The relay fee is capped here and again on the remote chain.
//! - Buys are limited to listed assets, their listed pools and a maximum size.
//! - Returning USDC never depends on the admin: it has no listing, limit or pause.
//!
//! Admin powers: list assets and their pools, set limits, pause buys. The admin cannot move funds, redirect
//! orders or upgrade the contract. An admin who listed only dead pools could block sales made through the
//! gateway, so users can always call Circle directly with the same order and skip this contract.
#![no_std]

use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient, Address,
    Bytes, BytesN, Env, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GatewayError {
    BuysPaused = 950,
    Expired = 951,
    BadAmount = 952,
    AssetNotListed = 953,
    PoolNotListed = 954,
    AboveLimit = 955,
    BadConfig = 956,
    UnsupportedAddress = 957,
    MinimumMissing = 958,
    RelayFeeTooHigh = 959,
}

/// Circle's TokenMessengerMinter on Stellar.
#[contractclient(name = "CctpClient")]
pub trait Cctp {
    fn get_min_fee(env: Env, burn_token: Address) -> i128;
    fn get_min_fee_amount(env: Env, burn_token: Address, amount: i128) -> i128;
    #[allow(clippy::too_many_arguments)]
    fn deposit_for_burn_with_hook(
        env: Env,
        caller: Address,
        amount: i128,
        destination_domain: u32,
        mint_recipient: BytesN<32>,
        burn_token: Address,
        destination_caller: BytesN<32>,
        max_fee: i128,
        min_finality_threshold: u32,
        hook_data: Bytes,
    );
}

/// Where orders go. Fixed at deployment.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Remote {
    /// Circle's number for the destination chain. Base is 6.
    pub domain: u32,
    pub router: BytesN<20>,
    pub account_implementation: BytesN<20>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Asset {
    pub pools: Vec<BytesN<20>>,
    /// Largest single buy in USDC, 7 decimals.
    pub max_buy: i128,
}

#[contracttype]
enum Key {
    Admin,
    Usdc,
    Cctp,
    Remote,
    Paused,
    Asset(BytesN<20>),
}

#[contractevent(topics = ["order"])]
pub struct OrderSent {
    #[topic]
    pub user: Address,
    pub account: BytesN<20>,
    pub action: u32,
    pub token: BytesN<20>,
    pub usdc: i128,
    pub amount: u128,
    pub min_out: u128,
    pub deadline: u64,
}

#[contractevent(topics = ["asset_set"])]
pub struct AssetSet {
    #[topic]
    pub token: BytesN<20>,
    /// Zero when the asset was delisted.
    pub max_buy: i128,
}

#[contractevent(topics = ["buys_paused"])]
pub struct BuysPaused {
    pub paused: bool,
}

const RETURN: u8 = 0;
const BUY: u8 = 1;
const SELL: u8 = 2;
const ORDER_VERSION: u8 = 1;

/// CCTP counts USDC in 6 decimals and Stellar in 7, so amounts must be a multiple of this.
const CCTP_UNIT: i128 = 10;
/// Burned to carry an order that sends no money, if Circle ever charges a minimum fee on Stellar. It comes
/// back with the proceeds. Without such a fee one unit is enough.
const PAID_CARRIER: i128 = 1_000_000; // 0.1 USDC
/// OrbitRouter.MAX_RELAY_FEE: 2 USDC with 6 decimals.
const MAX_RELAY_FEE: u128 = 2_000_000;
/// Stellar blocks are final when closed, so waiting for finality costs no time and no fee.
const FINALIZED: u32 = 2000;
const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = DAY_IN_LEDGERS;
const TTL_EXTEND: u32 = 518_400; // ~30 days

#[contract]
pub struct Gateway;

#[contractimpl]
impl Gateway {
    pub fn __constructor(env: Env, admin: Address, usdc: Address, cctp: Address, remote: Remote) {
        if TokenClient::new(&env, &usdc).decimals() != 7 {
            panic_with_error!(&env, GatewayError::BadConfig);
        }
        let store = env.storage().instance();
        store.set(&Key::Admin, &admin);
        store.set(&Key::Usdc, &usdc);
        store.set(&Key::Cctp, &cctp);
        store.set(&Key::Remote, &remote);
        store.set(&Key::Paused, &false);
    }

    /// Spend `amount` USDC on `token`. If it cannot be bought for at least `min_out` by `deadline`, the USDC
    /// comes back to `user`, less the relay fee of at most `max_relay_fee` (6 decimals).
    #[allow(clippy::too_many_arguments)]
    pub fn buy(
        env: Env,
        user: Address,
        amount: i128,
        token: BytesN<20>,
        pool: BytesN<20>,
        min_out: u128,
        deadline: u64,
        max_relay_fee: u128,
    ) {
        user.require_auth();
        if env.storage().instance().get(&Key::Paused).unwrap_or(false) {
            panic_with_error!(&env, GatewayError::BuysPaused);
        }
        let asset = Self::asset(env.clone(), token.clone()).unwrap_or_else(|| panic_with_error!(&env, GatewayError::AssetNotListed));
        if !asset.pools.contains(&pool) {
            panic_with_error!(&env, GatewayError::PoolNotListed);
        }
        if amount <= 0 || amount % CCTP_UNIT != 0 {
            panic_with_error!(&env, GatewayError::BadAmount);
        }
        if amount > asset.max_buy {
            panic_with_error!(&env, GatewayError::AboveLimit);
        }
        check_terms(&env, min_out, deadline);
        send(&env, &user, amount, Order { action: BUY, token, pool, amount: 0, min_out, deadline, max_relay_fee });
    }

    /// Sell `amount` of `token` from the user's remote account and bring the USDC back to `user`.
    #[allow(clippy::too_many_arguments)]
    pub fn sell(
        env: Env,
        user: Address,
        token: BytesN<20>,
        pool: BytesN<20>,
        amount: u128,
        min_out: u128,
        deadline: u64,
        max_relay_fee: u128,
    ) {
        user.require_auth();
        if let Some(asset) = Self::asset(env.clone(), token.clone()) {
            if !asset.pools.contains(&pool) {
                panic_with_error!(&env, GatewayError::PoolNotListed);
            }
        }
        if amount == 0 {
            panic_with_error!(&env, GatewayError::BadAmount);
        }
        check_terms(&env, min_out, deadline);
        send(&env, &user, carrier(&env), Order { action: SELL, token, pool, amount, min_out, deadline, max_relay_fee });
    }

    /// Bring back all USDC waiting in the user's remote account.
    pub fn recall(env: Env, user: Address, max_relay_fee: u128) {
        user.require_auth();
        let none = BytesN::from_array(&env, &[0; 20]);
        let order = Order { action: RETURN, token: none.clone(), pool: none, amount: 0, min_out: 0, deadline: 0, max_relay_fee };
        send(&env, &user, carrier(&env), order);
    }

    /// The remote account of `user`: a CREATE2 address, the same before and after it is deployed.
    pub fn remote_account(env: Env, user: Address) -> BytesN<20> {
        let (owner, _) = owner_key(&env, &user);
        let remote = Self::remote(env.clone());
        // Creation code of an ERC-1167 minimal proxy, as deployed by OpenZeppelin Clones.
        let mut code = Bytes::from_array(
            &env,
            &[0x3d, 0x60, 0x2d, 0x80, 0x60, 0x0a, 0x3d, 0x39, 0x81, 0xf3, 0x36, 0x3d, 0x3d, 0x37, 0x3d, 0x3d, 0x3d, 0x36, 0x3d, 0x73],
        );
        code.append(remote.account_implementation.as_ref());
        code.extend_from_array(&[0x5a, 0xf4, 0x3d, 0x82, 0x80, 0x3e, 0x90, 0x3d, 0x91, 0x60, 0x2b, 0x57, 0xfd, 0x5b, 0xf3]);
        let code_hash = env.crypto().keccak256(&code).to_bytes();

        let mut seed = Bytes::from_array(&env, &[0xff]);
        seed.append(remote.router.as_ref());
        seed.append(owner.as_ref());
        seed.append(code_hash.as_ref());
        let hash = env.crypto().keccak256(&seed).to_array();
        let mut account = [0u8; 20];
        account.copy_from_slice(&hash[12..]);
        BytesN::from_array(&env, &account)
    }

    pub fn remote(env: Env) -> Remote {
        env.storage().instance().get(&Key::Remote).unwrap()
    }

    pub fn asset(env: Env, token: BytesN<20>) -> Option<Asset> {
        env.storage().persistent().get(&Key::Asset(token))
    }

    pub fn buys_paused(env: Env) -> bool {
        env.storage().instance().get(&Key::Paused).unwrap_or(false)
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&Key::Admin).unwrap()
    }

    /// List an asset, or delist it by passing no pools.
    pub fn set_asset(env: Env, token: BytesN<20>, pools: Vec<BytesN<20>>, max_buy: i128) {
        Self::admin(env.clone()).require_auth();
        let key = Key::Asset(token.clone());
        if pools.is_empty() {
            env.storage().persistent().remove(&key);
            AssetSet { token, max_buy: 0 }.publish(&env);
            return;
        }
        if max_buy <= 0 {
            panic_with_error!(&env, GatewayError::BadConfig);
        }
        env.storage().persistent().set(&key, &Asset { pools, max_buy });
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        AssetSet { token, max_buy }.publish(&env);
    }

    /// Stops new buys. Selling and returning USDC keep working.
    pub fn pause_buys(env: Env, paused: bool) {
        Self::admin(env.clone()).require_auth();
        env.storage().instance().set(&Key::Paused, &paused);
        BuysPaused { paused }.publish(&env);
    }
}

struct Order {
    action: u8,
    token: BytesN<20>,
    pool: BytesN<20>,
    amount: u128,
    min_out: u128,
    deadline: u64,
    max_relay_fee: u128,
}

fn check_terms(env: &Env, min_out: u128, deadline: u64) {
    // The minimum is the user's only price protection, so an order without one is refused.
    if min_out == 0 {
        panic_with_error!(env, GatewayError::MinimumMissing);
    }
    if deadline <= env.ledger().timestamp() {
        panic_with_error!(env, GatewayError::Expired);
    }
}

fn carrier(env: &Env) -> i128 {
    let store = env.storage().instance();
    let usdc: Address = store.get(&Key::Usdc).unwrap();
    let cctp: Address = store.get(&Key::Cctp).unwrap();
    if CctpClient::new(env, &cctp).get_min_fee(&usdc) > 0 {
        PAID_CARRIER
    } else {
        CCTP_UNIT
    }
}

fn send(env: &Env, user: &Address, usdc_amount: i128, order: Order) {
    if order.max_relay_fee > MAX_RELAY_FEE {
        panic_with_error!(env, GatewayError::RelayFeeTooHigh);
    }
    let store = env.storage().instance();
    store.extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    let asset_key = Key::Asset(order.token.clone());
    if env.storage().persistent().has(&asset_key) {
        env.storage().persistent().extend_ttl(&asset_key, TTL_THRESHOLD, TTL_EXTEND);
    }
    let usdc: Address = store.get(&Key::Usdc).unwrap();
    let cctp: Address = store.get(&Key::Cctp).unwrap();
    let remote: Remote = store.get(&Key::Remote).unwrap();
    let (_, is_contract) = owner_key(env, user);
    let account = Gateway::remote_account(env.clone(), user.clone());

    // Layout read by OrbitRouter._decode, big endian.
    let mut hook = Bytes::from_array(env, &[ORDER_VERSION, order.action, is_contract as u8]);
    hook.append(order.token.as_ref());
    hook.append(order.pool.as_ref());
    hook.extend_from_array(&order.amount.to_be_bytes());
    hook.extend_from_array(&order.min_out.to_be_bytes());
    hook.extend_from_array(&order.deadline.to_be_bytes());
    hook.extend_from_array(&order.max_relay_fee.to_be_bytes());

    // The approval covers exactly this burn, which uses it up. Its expiry is part of what the user signs, so
    // it must not change while the transaction waits for a ledger: it only moves once a day.
    let expiry = (env.ledger().sequence() / DAY_IN_LEDGERS + 2) * DAY_IN_LEDGERS;
    TokenClient::new(env, &usdc).approve(user, &cctp, &usdc_amount, &expiry);
    let circle = CctpClient::new(env, &cctp);
    let max_fee = circle.get_min_fee_amount(&usdc, &usdc_amount);
    circle.deposit_for_burn_with_hook(
        user,
        &usdc_amount,
        &remote.domain,
        &pad(env, &account),
        &usdc,
        &pad(env, &remote.router),
        &max_fee,
        &FINALIZED,
        &hook,
    );
    OrderSent {
        user: user.clone(),
        account,
        action: order.action as u32,
        token: order.token,
        usdc: usdc_amount,
        amount: order.amount,
        min_out: order.min_out,
        deadline: order.deadline,
    }
    .publish(env);
}

/// The 32-byte key behind a Stellar address, and whether the address is a contract.
fn owner_key(env: &Env, user: &Address) -> (BytesN<32>, bool) {
    match AddressPayload::from_address(user) {
        Some(AddressPayload::AccountIdPublicKeyEd25519(key)) => (key, false),
        Some(AddressPayload::ContractIdHash(hash)) => (hash, true),
        _ => panic_with_error!(env, GatewayError::UnsupportedAddress),
    }
}

fn pad(env: &Env, address: &BytesN<20>) -> BytesN<32> {
    let mut out = [0u8; 32];
    out[12..].copy_from_slice(&address.to_array());
    BytesN::from_array(env, &out)
}

#[cfg(test)]
mod test;
