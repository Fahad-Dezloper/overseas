//! Events emitted on every state change, consumed by the indexer (apps/api).
use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["deposit"])]
pub struct Deposit {
    #[topic]
    pub owner: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent(topics = ["withdraw_req"])]
pub struct WithdrawRequested {
    #[topic]
    pub owner: Address,
    pub shares: i128,
    pub unlock_at: u64,
}

#[contractevent(topics = ["withdraw_cancel"])]
pub struct WithdrawCancelled {
    #[topic]
    pub owner: Address,
    pub shares: i128,
}

#[contractevent(topics = ["withdraw"])]
pub struct Withdraw {
    #[topic]
    pub owner: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent(topics = ["market_set"])]
pub struct MarketSet {
    #[topic]
    pub market: soroban_sdk::Symbol,
    pub enabled: bool,
}

#[contractevent(topics = ["paused"])]
pub struct PausedSet {
    pub paused: bool,
}

#[contractevent(topics = ["config"])]
pub struct ConfigSet {
    pub admin: Address,
    pub fee_recipient: Address,
    pub protocol_fee_bps: u32,
    pub exec_fee: i128,
    pub withdraw_cooldown: u64,
    pub order_expiry: u64,
}
