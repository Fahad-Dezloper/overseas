use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
/// Codes start at 100 so they never collide with oracle adapter errors (1-9), which propagate
/// unchanged when a price is unavailable (e.g. `NotYet`, `Stale`, `MarketClosed`).
pub enum Error {
    InvalidAmount = 100,
    Overflow = 101,
    Paused = 102,
    NoPendingWithdrawal = 103,
    CooldownActive = 104,
    InsufficientShares = 105,
    InsufficientLiquidity = 106,
    VaultInsolvent = 107,
    BadConfig = 108,
    UnknownMarket = 109,
    MarketDisabled = 110,
    OrderNotFound = 111,
    PositionNotFound = 112,
    LeverageTooHigh = 113,
    CollateralTooLow = 114,
    OpenInterestCap = 115,
    NotExpired = 116,
    StillExecutable = 117,
    CloseAlreadyRequested = 118,
    NoCloseRequested = 119,
    NotLiquidatable = 120,
    NotTriggered = 121,
}
