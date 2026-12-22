import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: Health
 */
export interface Health {
  borrow_fee: bigint;
  /**
   * collateral + pnl − borrow − funding.
   */
  equity: bigint;
  funding_fee: bigint;
  liquidatable: boolean;
  /**
   * size × maintenance margin.
   */
  maintenance: bigint;
  pnl: bigint;
  /**
   * Latest oracle price used for the check.
   */
  price: bigint;
}

/**
 * Struct: PositionFees
 */
export interface PositionFees {
  /**
   * Borrow fee owed (≥ 0).
   */
  borrow: bigint;
  /**
   * Funding owed; negative means the position receives funding.
   */
  funding: bigint;
}

/**
 * Struct: VaultInfo
 */
export interface VaultInfo {
  assets: bigint;
  nav: bigint;
  reserved: bigint;
  total_shares: bigint;
  /**
   * Unrealised PnL of all traders as counted in NAV (positive: traders are up).
   */
  trader_pnl: bigint;
}

/**
 * Codes start at 100 so they never collide with oracle adapter errors (1-9), which propagate
 * unchanged when a price is unavailable (e.g. `NotYet`, `Stale`, `MarketClosed`).
 */
export const Error = {
  100 : { message: "InvalidAmount" },
  101 : { message: "Overflow" },
  102 : { message: "Paused" },
  103 : { message: "NoPendingWithdrawal" },
  104 : { message: "CooldownActive" },
  105 : { message: "InsufficientShares" },
  106 : { message: "InsufficientLiquidity" },
  107 : { message: "VaultInsolvent" },
  108 : { message: "BadConfig" },
  109 : { message: "UnknownMarket" },
  110 : { message: "MarketDisabled" },
  111 : { message: "OrderNotFound" },
  112 : { message: "PositionNotFound" },
  113 : { message: "LeverageTooHigh" },
  114 : { message: "CollateralTooLow" },
  115 : { message: "OpenInterestCap" },
  116 : { message: "NotExpired" },
  117 : { message: "StillExecutable" },
  118 : { message: "CloseAlreadyRequested" },
  119 : { message: "NoCloseRequested" },
  120 : { message: "NotLiquidatable" },
  121 : { message: "NotTriggered" }
}

/**
 * Event: Deposit
 */
export interface DepositEvent {
  name: "Deposit";
  data: {
    owner: string;
    amount?: bigint;
    shares?: bigint;
  };
}

/**
 * Event: Withdraw
 */
export interface WithdrawEvent {
  name: "Withdraw";
  data: {
    owner: string;
    amount?: bigint;
    shares?: bigint;
  };
}

/**
 * Event: ConfigSet
 */
export interface ConfigSetEvent {
  name: "ConfigSet";
  data: {
    admin?: string;
    fee_recipient?: string;
    protocol_fee_bps?: number;
    exec_fee?: bigint;
    withdraw_cooldown?: bigint;
    order_expiry?: bigint;
  };
}

/**
 * Event: MarketSet
 */
export interface MarketSetEvent {
  name: "MarketSet";
  data: {
    market: string;
    enabled?: boolean;
  };
}

/**
 * Event: PausedSet
 */
export interface PausedSetEvent {
  name: "PausedSet";
  data: {
    paused?: boolean;
  };
}

/**
 * Event: Liquidated
 */
export interface LiquidatedEvent {
  name: "Liquidated";
  data: {
    liquidator: string;
    position_id?: bigint;
    reward?: bigint;
    equity?: bigint;
  };
}

/**
 * Event: FeesClaimed
 */
export interface FeesClaimedEvent {
  name: "FeesClaimed";
  data: {
    recipient: string;
    amount?: bigint;
  };
}

/**
 * Event: TriggersSet
 */
export interface TriggersSetEvent {
  name: "TriggersSet";
  data: {
    trader: string;
    position_id?: bigint;
    tp?: bigint;
    sl?: bigint;
  };
}

/**
 * Event: OrderCreated
 */
export interface OrderCreatedEvent {
  name: "OrderCreated";
  data: {
    trader: string;
    market: string;
    order_id?: bigint;
    is_long?: boolean;
    collateral?: bigint;
    size?: bigint;
    acceptable_price?: bigint;
    created_at?: bigint;
  };
}

/**
 * Event: CloseCancelled
 */
export interface CloseCancelledEvent {
  name: "CloseCancelled";
  data: {
    trader: string;
    position_id?: bigint;
    reason?: number;
  };
}

/**
 * Event: CloseRequested
 */
export interface CloseRequestedEvent {
  name: "CloseRequested";
  data: {
    trader: string;
    position_id?: bigint;
    acceptable_price?: bigint;
    requested_at?: bigint;
  };
}

/**
 * Event: OrderCancelled
 */
export interface OrderCancelledEvent {
  name: "OrderCancelled";
  data: {
    trader: string;
    order_id?: bigint;
    /**
     * See `crate::orders::reason`.
     */
    reason?: number;
  };
}

/**
 * Event: PositionClosed
 */
export interface PositionClosedEvent {
  name: "PositionClosed";
  data: {
    trader: string;
    market: string;
    position_id?: bigint;
    /**
     * See `crate::position::CloseKind`.
     */
    kind?: number;
    exit_price?: bigint;
    pnl?: bigint;
    fees?: bigint;
    payout?: bigint;
    oracle_ts?: bigint;
  };
}

/**
 * Event: PositionOpened
 */
export interface PositionOpenedEvent {
  name: "PositionOpened";
  data: {
    trader: string;
    market: string;
    position_id?: bigint;
    order_id?: bigint;
    is_long?: boolean;
    size?: bigint;
    collateral?: bigint;
    entry_price?: bigint;
    open_fee?: bigint;
    oracle_ts?: bigint;
  };
}

/**
 * Event: WithdrawCancelled
 */
export interface WithdrawCancelledEvent {
  name: "WithdrawCancelled";
  data: {
    owner: string;
    shares?: bigint;
  };
}

/**
 * Event: WithdrawRequested
 */
export interface WithdrawRequestedEvent {
  name: "WithdrawRequested";
  data: {
    owner: string;
    shares?: bigint;
    unlock_at?: bigint;
  };
}

/**
 * Struct: MarketConfig
 */
export interface MarketConfig {
  /**
   * Borrow fee per second at 100% utilisation of the OI caps, RATE_SCALE.
   */
  borrow_rate: bigint;
  close_fee_bps: number;
  /**
   * New positions allowed. Closing and liquidation always work.
   */
  enabled: boolean;
  /**
   * Funding per second at 100% skew (all OI on one side), RATE_SCALE.
   */
  funding_factor: bigint;
  /**
   * Paid to the liquidator out of the position's collateral, as bps of size.
   */
  liquidation_fee_bps: number;
  /**
   * Liquidatable when equity < size * maintenance_margin_bps.
   */
  maintenance_margin_bps: number;
  /**
   * Maximum size / collateral, as a whole multiple (e.g. 25 = 25x).
   */
  max_leverage: number;
  /**
   * Open-interest caps in USDC notional.
   */
  max_oi_long: bigint;
  max_oi_short: bigint;
  /**
   * Maximum profit per position, as bps of its collateral.
   */
  max_profit_bps: number;
  /**
   * Minimum collateral per position after the open fee (USDC).
   */
  min_collateral: bigint;
  open_fee_bps: number;
}

/**
 * Union: OpenResult
 */
 export type OpenResult =
  { tag: "Opened"; values: readonly [bigint] } |
  { tag: "Refunded"; values: readonly [number] };

/**
 * Aggregate of all open positions on one side of a market.
 */
export interface Side {
  /**
   * Total collateral of the side's positions.
   */
  collateral: bigint;
  /**
   * Total capped profit the side can ever be paid.
   */
  max_profit: bigint;
  /**
   * Total notional (USDC).
   */
  size: bigint;
  /**
   * Sum of size_i * PRICE_SCALE / entry_i. Side PnL at price p is units * p / PRICE_SCALE - size.
   */
  units: bigint;
}

/**
 * A request to open a position, waiting for the next oracle round.
 */
export interface Order {
  /**
   * Worst fill price accepted: a long fills at or below it, a short at or above it.
   */
  acceptable_price: bigint;
  /**
   * Collateral posted, before the open fee.
   */
  collateral: bigint;
  created_at: bigint;
  exec_fee: bigint;
  id: bigint;
  is_long: boolean;
  market: string;
  /**
   * Notional in USDC.
   */
  size: bigint;
  sl: bigint;
  /**
   * Take-profit and stop-loss prices; 0 means unset.
   */
  tp: bigint;
  trader: string;
  /**
   * Execution fee escrowed for a future TP/SL trigger (0 when no trigger is set).
   */
  trigger_fee: bigint;
}

/**
 * Struct: Config
 */
export interface Config {
  /**
   * OrbitFX oracle adapter.
   */
  adapter: string;
  admin: string;
  /**
   * Fixed fee paid by the trader at request time to whoever executes the request.
   */
  exec_fee: bigint;
  /**
   * Receives the protocol share of trading fees.
   */
  fee_recipient: string;
  /**
   * Seconds after which an unexecuted request may be cancelled.
   */
  order_expiry: bigint;
  /**
   * Share of open/close fees that goes to the protocol instead of the vault.
   */
  protocol_fee_bps: number;
  /**
   * SEP-41 token used for margin, PnL and vault deposits (USDC, 7 decimals).
   */
  usdc: string;
  /**
   * Seconds between `request_withdraw` and `withdraw`.
   */
  withdraw_cooldown: bigint;
}

/**
 * Every USDC unit held by the contract belongs to exactly one of these buckets:
 * `token.balance(contract) == vault_assets + collateral + escrow + protocol_fees`.
 */
export interface Balances {
  /**
   * Margin backing open positions.
   */
  collateral: bigint;
  /**
   * Collateral and execution fees of requests that have not been executed yet.
   */
  escrow: bigint;
  /**
   * Protocol fees not yet claimed by the fee recipient.
   */
  protocol_fees: bigint;
  /**
   * Sum of the maximum payouts of all open positions; vault assets never drop below it.
   */
  reserved: bigint;
  /**
   * LP shares outstanding, including shares queued for withdrawal.
   */
  total_shares: bigint;
  /**
   * USDC owned by liquidity providers (before unrealised trader PnL).
   */
  vault_assets: bigint;
}

/**
 * Struct: Position
 */
export interface Position {
  borrow_index: bigint;
  close_acceptable: bigint;
  /**
   * Pending close request: time requested (0 = none), worst accepted price, escrowed fee.
   */
  close_at: bigint;
  close_exec_fee: bigint;
  /**
   * Collateral after the open fee.
   */
  collateral: bigint;
  entry_price: bigint;
  funding_index: bigint;
  id: bigint;
  is_long: boolean;
  market: string;
  /**
   * Profit cap of this position (collateral * max_profit_bps at open).
   */
  max_profit: bigint;
  opened_at: bigint;
  size: bigint;
  sl: bigint;
  tp: bigint;
  trader: string;
  /**
   * Escrowed fee for whoever executes the TP/SL trigger; refunded if the position ends otherwise.
   */
  trigger_fee: bigint;
  /**
   * TP/SL only trigger on oracle rounds published after this time (no look-ahead).
   */
  trigger_set_at: bigint;
  /**
   * size * PRICE_SCALE / entry_price, rounded down; this exact value is added to and removed
   * from the market side.
   */
  units: bigint;
}

/**
 * Struct: MarketState
 */
export interface MarketState {
  /**
   * Cumulative borrow fee per unit of size, RATE_SCALE.
   */
  borrow_index: bigint;
  /**
   * Cumulative funding per unit of size paid by longs (negative: paid by shorts), RATE_SCALE.
   */
  funding_index: bigint;
  last_accrual: bigint;
  /**
   * Last price used by a fill, close or liquidation. Values open positions while the market is
   * closed (weekend), when the oracle price does not move.
   */
  last_price: bigint;
  long: Side;
  short: Side;
}

/**
 * Struct: PendingWithdrawal
 */
export interface PendingWithdrawal {
  shares: bigint;
  unlock_at: bigint;
}

/**
 * Union: CloseResult
 */
 export type CloseResult =
  /**
   * USDC paid to the trader.
   */
  { tag: "Closed"; values: readonly [bigint] } |
  /**
   * Close request dropped; the position stays open.
   */
  { tag: "Cancelled"; values: readonly [number] };
    export type ContractEvent = DepositEvent | WithdrawEvent | ConfigSetEvent | MarketSetEvent | PausedSetEvent | LiquidatedEvent | FeesClaimedEvent | TriggersSetEvent | OrderCreatedEvent | CloseCancelledEvent | CloseRequestedEvent | OrderCancelledEvent | PositionClosedEvent | PositionOpenedEvent | WithdrawCancelledEvent | WithdrawRequestedEvent;
    