use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    Overflow = 2,
    Paused = 3,
    NoPendingWithdrawal = 4,
    CooldownActive = 5,
    InsufficientShares = 6,
    InsufficientLiquidity = 7,
    VaultInsolvent = 8,
    BadConfig = 9,
    UnknownMarket = 10,
    MarketDisabled = 11,
    OrderNotFound = 12,
    PositionNotFound = 13,
    LeverageTooHigh = 14,
    CollateralTooLow = 15,
    OpenInterestCap = 16,
    NotExpired = 17,
    StillExecutable = 18,
    CloseAlreadyRequested = 19,
    NoCloseRequested = 20,
    NotLiquidatable = 21,
    NotTriggered = 22,
}
