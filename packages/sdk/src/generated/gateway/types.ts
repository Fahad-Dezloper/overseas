import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: Asset
 */
export interface Asset {
  /**
   * Largest single buy in USDC, 7 decimals.
   */
  max_buy: bigint;
  pools: Array<Uint8Array>;
}

/**
 * Where orders go. Fixed at deployment.
 */
export interface Remote {
  account_implementation: Uint8Array;
  /**
   * Circle's number for the destination chain. Base is 6.
   */
  domain: number;
  router: Uint8Array;
}

/**
 * Event: AssetSet
 */
export interface AssetSetEvent {
  name: "AssetSet";
  data: {
    token: Uint8Array;
    /**
     * Zero when the asset was delisted.
     */
    max_buy?: bigint;
  };
}

/**
 * Event: OrderSent
 */
export interface OrderSentEvent {
  name: "OrderSent";
  data: {
    user: string;
    account?: Uint8Array;
    action?: number;
    token?: Uint8Array;
    usdc?: bigint;
    amount?: bigint;
    min_out?: bigint;
    deadline?: bigint;
  };
}

/**
 * Event: BuysPaused
 */
export interface BuysPausedEvent {
  name: "BuysPaused";
  data: {
    paused?: boolean;
  };
}

/**
 * Error Enum: GatewayError
 */
export const GatewayError = {
  950 : { message: "BuysPaused" },
  951 : { message: "Expired" },
  952 : { message: "BadAmount" },
  953 : { message: "AssetNotListed" },
  954 : { message: "PoolNotListed" },
  955 : { message: "AboveLimit" },
  956 : { message: "BadConfig" },
  957 : { message: "UnsupportedAddress" },
  958 : { message: "MinimumMissing" },
  959 : { message: "RelayFeeTooHigh" }
}
    export type ContractEvent = AssetSetEvent | OrderSentEvent | BuysPausedEvent;
    