import {Address} from '@stellar/stellar-sdk';

    /**
 * Part of an order sent to one venue.
 */
 export type Leg =
  /**
   * Amount in, token path from input to output.
   */
  { tag: "Soroswap"; values: readonly [bigint, Array<string>] } |
  /**
   * Amount in, pool hops ending at the output token.
   */
  { tag: "Aquarius"; values: readonly [bigint, Array<[Array<string>, Uint8Array, string]>] };

/**
 * What one leg actually delivered.
 */
export interface Fill {
  amount_in: bigint;
  amount_out: bigint;
  venue: string;
}

/**
 * Struct: Config
 */
export interface Config {
  adapter: string;
  admin: string;
  aquarius: string;
  paused: boolean;
  soroswap: string;
  usdc: string;
}

/**
 * Event: Swapped
 */
export interface SwappedEvent {
  name: "Swapped";
  data: {
    user: string;
    token_in: string;
    token_out: string;
    amount_in?: bigint;
    amount_out?: bigint;
    min_out?: bigint;
    /**
     * Oracle price used for the check, 14 decimals; 0 when the swap was not checked.
     */
    oracle_price?: bigint;
    fills?: Array<Fill>;
  };
}

/**
 * Event: TokenSet
 */
export interface TokenSetEvent {
  name: "TokenSet";
  data: {
    token: string;
    listed?: boolean;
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
 * Codes start at 900: Aquarius uses 1xx, 2xx and 2xxx, the exchange 1xx, the oracle adapter 1-9.
 */
export const RouterError = {
  900 : { message: "Paused" },
  901 : { message: "Expired" },
  902 : { message: "BadAmount" },
  903 : { message: "BadRoute" },
  904 : { message: "TokenNotListed" },
  905 : { message: "BadConfig" },
  906 : { message: "BelowMinimum" },
  907 : { message: "BelowOracle" },
  908 : { message: "OracleUnavailable" },
  909 : { message: "InputNotSpent" },
  910 : { message: "Overflow" }
}

/**
 * Struct: TokenConfig
 */
export interface TokenConfig {
  decimals: number;
  /**
   * Oracle adapter market that prices one whole token in USD. None: there is no feed.
   */
  market: string | null;
  /**
   * How far below the oracle value a swap may settle.
   */
  max_gap_bps: number;
}
    export type ContractEvent = SwappedEvent | TokenSetEvent | PausedSetEvent;
    