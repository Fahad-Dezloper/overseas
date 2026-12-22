//! OrbitFX exchange: USDC liquidity vault + perpetual positions. Built in Phase 1.3 onward.
#![no_std]
use soroban_sdk::{contract, contractimpl, Env};

#[contract]
pub struct Exchange;

#[contractimpl]
impl Exchange {
    pub fn version(_env: Env) -> u32 {
        1
    }
}
