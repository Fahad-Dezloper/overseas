//! Admin-only configuration: global parameters, pause, roles.
use soroban_sdk::{Address, Env};

use crate::errors::Error;
use crate::events;
use crate::storage::{self, Config};

/// 10 USDC.
pub const MAX_EXEC_FEE: i128 = 100_000_000;
pub const MAX_PROTOCOL_FEE_BPS: u32 = 5_000;
pub const MAX_WITHDRAW_COOLDOWN: u64 = 7 * 86_400;
pub const MIN_ORDER_EXPIRY: u64 = 60;
pub const MAX_ORDER_EXPIRY: u64 = 86_400;

pub fn require_admin(env: &Env) -> Config {
    let cfg = storage::config(env);
    cfg.admin.require_auth();
    cfg
}

fn save(env: &Env, cfg: &Config) {
    storage::set_config(env, cfg);
    events::ConfigSet {
        admin: cfg.admin.clone(),
        fee_recipient: cfg.fee_recipient.clone(),
        protocol_fee_bps: cfg.protocol_fee_bps,
        exec_fee: cfg.exec_fee,
        withdraw_cooldown: cfg.withdraw_cooldown,
        order_expiry: cfg.order_expiry,
    }
    .publish(env);
}

pub fn set_params(env: &Env, protocol_fee_bps: u32, exec_fee: i128, withdraw_cooldown: u64, order_expiry: u64) -> Result<(), Error> {
    let mut cfg = require_admin(env);
    if protocol_fee_bps > MAX_PROTOCOL_FEE_BPS
        || !(0..=MAX_EXEC_FEE).contains(&exec_fee)
        || withdraw_cooldown > MAX_WITHDRAW_COOLDOWN
        || !(MIN_ORDER_EXPIRY..=MAX_ORDER_EXPIRY).contains(&order_expiry)
    {
        return Err(Error::BadConfig);
    }
    cfg.protocol_fee_bps = protocol_fee_bps;
    cfg.exec_fee = exec_fee;
    cfg.withdraw_cooldown = withdraw_cooldown;
    cfg.order_expiry = order_expiry;
    save(env, &cfg);
    Ok(())
}

pub fn set_admin(env: &Env, new_admin: Address) {
    let mut cfg = require_admin(env);
    new_admin.require_auth();
    cfg.admin = new_admin;
    save(env, &cfg);
}

pub fn set_fee_recipient(env: &Env, recipient: Address) {
    let mut cfg = require_admin(env);
    cfg.fee_recipient = recipient;
    save(env, &cfg);
}

pub fn set_paused(env: &Env, paused: bool) {
    require_admin(env);
    storage::set_paused(env, paused);
    events::PausedSet { paused }.publish(env);
}
