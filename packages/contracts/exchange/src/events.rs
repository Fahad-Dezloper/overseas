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
