import {Address} from '@stellar/stellar-sdk';

    /**
 * Error Enum: OracleError
 */
export const OracleError = {
  1 : { message: "NonPositivePrice" },
  2 : { message: "TimestampNotIncreasing" }
}

/**
 * Union: Asset
 */
 export type Asset =
  { tag: "Stellar"; values: readonly [string] } |
  { tag: "Other"; values: readonly [string] };

/**
 * Struct: PriceData
 */
export interface PriceData {
  price: bigint;
  timestamp: bigint;
}
    
    