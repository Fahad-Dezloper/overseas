import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: Quote
 */
export interface Quote {
  /**
   * Asset price in USD with 14 decimals.
   */
  price: bigint;
  timestamp: bigint;
}

/**
 * One price feed: a SEP-40 oracle contract and the asset key inside it.
 */
export interface Source {
  asset: Asset;
  oracle: string;
}

/**
 * Event: MarketSet
 */
export interface MarketSetEvent {
  name: "MarketSet";
  data: {
    market: string;
  };
}

/**
 * Error Enum: AdapterError
 */
export const AdapterError = {
  1 : { message: "UnknownMarket" },
  2 : { message: "NoPrice" },
  3 : { message: "Stale" },
  4 : { message: "Deviation" },
  5 : { message: "MarketClosed" },
  6 : { message: "BadConfig" },
  7 : { message: "NotYet" },
  8 : { message: "Overflow" },
  9 : { message: "FutureTimestamp" }
}

/**
 * Struct: MarketOracle
 */
export interface MarketOracle {
  /**
   * Optional second feed used only as a sanity check (empty or exactly one entry).
   * A Vec rather than Option because Option<struct> fields don't round-trip in SDK testutils.
   */
  check: Array<Source>;
  check_decimals: number;
  /**
   * FX and gold: closed Friday 21:00 UTC to Sunday 21:00 UTC.
   */
  fx_hours: boolean;
  max_age: bigint;
  max_deviation_bps: number;
  primary: Source;
  primary_decimals: number;
  /**
   * If true, a missing or stale check feed blocks trading (fail closed).
   */
  strict_check: boolean;
}

/**
 * Union: Asset
 */
 export type Asset =
  { tag: "Stellar"; values: readonly [string] } |
  { tag: "Other"; values: readonly [string] };
    export type ContractEvent = MarketSetEvent;
    