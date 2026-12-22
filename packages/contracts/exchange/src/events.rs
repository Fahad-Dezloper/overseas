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

#[contractevent(topics = ["order"])]
pub struct OrderCreated {
    #[topic]
    pub trader: Address,
    #[topic]
    pub market: soroban_sdk::Symbol,
    pub order_id: u64,
    pub is_long: bool,
    pub collateral: i128,
    pub size: i128,
    pub acceptable_price: i128,
    pub created_at: u64,
}

#[contractevent(topics = ["order_cancel"])]
pub struct OrderCancelled {
    #[topic]
    pub trader: Address,
    pub order_id: u64,
    /// See `crate::orders::reason`.
    pub reason: u32,
}

#[contractevent(topics = ["open"])]
pub struct PositionOpened {
    #[topic]
    pub trader: Address,
    #[topic]
    pub market: soroban_sdk::Symbol,
    pub position_id: u64,
    pub order_id: u64,
    pub is_long: bool,
    pub size: i128,
    pub collateral: i128,
    pub entry_price: i128,
    pub open_fee: i128,
    pub oracle_ts: u64,
}

#[contractevent(topics = ["close_req"])]
pub struct CloseRequested {
    #[topic]
    pub trader: Address,
    pub position_id: u64,
    pub acceptable_price: i128,
    pub requested_at: u64,
}

#[contractevent(topics = ["close_cancel"])]
pub struct CloseCancelled {
    #[topic]
    pub trader: Address,
    pub position_id: u64,
    pub reason: u32,
}

#[contractevent(topics = ["close"])]
pub struct PositionClosed {
    #[topic]
    pub trader: Address,
    #[topic]
    pub market: soroban_sdk::Symbol,
    pub position_id: u64,
    /// See `crate::position::CloseKind`.
    pub kind: u32,
    pub exit_price: i128,
    pub pnl: i128,
    pub fees: i128,
    pub payout: i128,
    pub oracle_ts: u64,
}

#[contractevent(topics = ["fees_claimed"])]
pub struct FeesClaimed {
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["liquidate"])]
pub struct Liquidated {
    #[topic]
    pub liquidator: Address,
    pub position_id: u64,
    pub reward: i128,
    pub equity: i128,
}

#[contractevent(topics = ["triggers"])]
pub struct TriggersSet {
    #[topic]
    pub trader: Address,
    pub position_id: u64,
    pub tp: i128,
    pub sl: i128,
}
