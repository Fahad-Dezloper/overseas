import {Asset, Remote, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Spend `amount` USDC on `token`. If it cannot be bought for at least `min_out` by `deadline`, the USDC
   * comes back to `user`, less the relay fee of at most `max_relay_fee` (6 decimals).
   */
  buy(args: { user: string | Address; amount: bigint; token: Uint8Array; pool: Uint8Array; min_out: bigint; deadline: bigint; max_relay_fee: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Sell `amount` of `token` from the user's remote account and bring the USDC back to `user`.
   */
  sell(args: { user: string | Address; token: Uint8Array; pool: Uint8Array; amount: bigint; min_out: bigint; deadline: bigint; max_relay_fee: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  admin(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  asset(args: { token: Uint8Array }, options?: MethodOptions): Promise<AssembledTransaction<Asset | null>>;
  /**
   * Bring back all USDC waiting in the user's remote account.
   */
  recall(args: { user: string | Address; max_relay_fee: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  remote(options?: MethodOptions): Promise<AssembledTransaction<Remote>>;
  /**
   * List an asset, or delist it by passing no pools.
   */
  set_asset(args: { token: Uint8Array; pools: Array<Uint8Array>; max_buy: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Stops new buys. Selling and returning USDC keep working.
   */
  pause_buys(args: { paused: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  buys_paused(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  /**
   * The remote account of `user`: a CREATE2 address, the same before and after it is deployed.
   */
  remote_account(args: { user: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Uint8Array>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABUFzc2V0AAAAAAAAAgAAACdMYXJnZXN0IHNpbmdsZSBidXkgaW4gVVNEQywgNyBkZWNpbWFscy4AAAAAB21heF9idXkAAAAACwAAAAAAAAAFcG9vbHMAAAAAAAPqAAAD7gAAABQ=", "AAAAAQAAACVXaGVyZSBvcmRlcnMgZ28uIEZpeGVkIGF0IGRlcGxveW1lbnQuAAAAAAAAAAAAAAZSZW1vdGUAAAAAAAMAAAAAAAAAFmFjY291bnRfaW1wbGVtZW50YXRpb24AAAAAA+4AAAAUAAAANUNpcmNsZSdzIG51bWJlciBmb3IgdGhlIGRlc3RpbmF0aW9uIGNoYWluLiBCYXNlIGlzIDYuAAAAAAAABmRvbWFpbgAAAAAABAAAAAAAAAAGcm91dGVyAAAAAAPuAAAAFA==", "AAAABQAAAAAAAAAAAAAACEFzc2V0U2V0AAAAAQAAAAlhc3NldF9zZXQAAAAAAAACAAAAAAAAAAV0b2tlbgAAAAAAA+4AAAAUAAAAAQAAACFaZXJvIHdoZW4gdGhlIGFzc2V0IHdhcyBkZWxpc3RlZC4AAAAAAAAHbWF4X2J1eQAAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAACU9yZGVyU2VudAAAAAAAAAEAAAAFb3JkZXIAAAAAAAAIAAAAAAAAAAR1c2VyAAAAEwAAAAEAAAAAAAAAB2FjY291bnQAAAAD7gAAABQAAAAAAAAAAAAAAAZhY3Rpb24AAAAAAAQAAAAAAAAAAAAAAAV0b2tlbgAAAAAAA+4AAAAUAAAAAAAAAAAAAAAEdXNkYwAAAAsAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAoAAAAAAAAAAAAAAAdtaW5fb3V0AAAAAAoAAAAAAAAAAAAAAAhkZWFkbGluZQAAAAYAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACkJ1eXNQYXVzZWQAAAAAAAEAAAALYnV5c19wYXVzZWQAAAAAAQAAAAAAAAAGcGF1c2VkAAAAAAABAAAAAAAAAAI=", "AAAABAAAAAAAAAAAAAAADEdhdGV3YXlFcnJvcgAAAAoAAAAAAAAACkJ1eXNQYXVzZWQAAAAAA7YAAAAAAAAAB0V4cGlyZWQAAAADtwAAAAAAAAAJQmFkQW1vdW50AAAAAAADuAAAAAAAAAAOQXNzZXROb3RMaXN0ZWQAAAAAA7kAAAAAAAAADVBvb2xOb3RMaXN0ZWQAAAAAAAO6AAAAAAAAAApBYm92ZUxpbWl0AAAAAAO7AAAAAAAAAAlCYWRDb25maWcAAAAAAAO8AAAAAAAAABJVbnN1cHBvcnRlZEFkZHJlc3MAAAAAA70AAAAAAAAADk1pbmltdW1NaXNzaW5nAAAAAAO+AAAAAAAAAA9SZWxheUZlZVRvb0hpZ2gAAAADvw==", "AAAAAAAAALdTcGVuZCBgYW1vdW50YCBVU0RDIG9uIGB0b2tlbmAuIElmIGl0IGNhbm5vdCBiZSBib3VnaHQgZm9yIGF0IGxlYXN0IGBtaW5fb3V0YCBieSBgZGVhZGxpbmVgLCB0aGUgVVNEQwpjb21lcyBiYWNrIHRvIGB1c2VyYCwgbGVzcyB0aGUgcmVsYXkgZmVlIG9mIGF0IG1vc3QgYG1heF9yZWxheV9mZWVgICg2IGRlY2ltYWxzKS4AAAAAA2J1eQAAAAAHAAAAAAAAAAR1c2VyAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAV0b2tlbgAAAAAAA+4AAAAUAAAAAAAAAARwb29sAAAD7gAAABQAAAAAAAAAB21pbl9vdXQAAAAACgAAAAAAAAAIZGVhZGxpbmUAAAAGAAAAAAAAAA1tYXhfcmVsYXlfZmVlAAAAAAAACgAAAAA=", "AAAAAAAAAFpTZWxsIGBhbW91bnRgIG9mIGB0b2tlbmAgZnJvbSB0aGUgdXNlcidzIHJlbW90ZSBhY2NvdW50IGFuZCBicmluZyB0aGUgVVNEQyBiYWNrIHRvIGB1c2VyYC4AAAAAAARzZWxsAAAABwAAAAAAAAAEdXNlcgAAABMAAAAAAAAABXRva2VuAAAAAAAD7gAAABQAAAAAAAAABHBvb2wAAAPuAAAAFAAAAAAAAAAGYW1vdW50AAAAAAAKAAAAAAAAAAdtaW5fb3V0AAAAAAoAAAAAAAAACGRlYWRsaW5lAAAABgAAAAAAAAANbWF4X3JlbGF5X2ZlZQAAAAAAAAoAAAAA", "AAAAAAAAAAAAAAAFYWRtaW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAAAAAAAAFYXNzZXQAAAAAAAABAAAAAAAAAAV0b2tlbgAAAAAAA+4AAAAUAAAAAQAAA+gAAAfQAAAABUFzc2V0AAAA", "AAAAAAAAADlCcmluZyBiYWNrIGFsbCBVU0RDIHdhaXRpbmcgaW4gdGhlIHVzZXIncyByZW1vdGUgYWNjb3VudC4AAAAAAAAGcmVjYWxsAAAAAAACAAAAAAAAAAR1c2VyAAAAEwAAAAAAAAANbWF4X3JlbGF5X2ZlZQAAAAAAAAoAAAAA", "AAAAAAAAAAAAAAAGcmVtb3RlAAAAAAAAAAAAAQAAB9AAAAAGUmVtb3RlAAA=", "AAAAAAAAADBMaXN0IGFuIGFzc2V0LCBvciBkZWxpc3QgaXQgYnkgcGFzc2luZyBubyBwb29scy4AAAAJc2V0X2Fzc2V0AAAAAAAAAwAAAAAAAAAFdG9rZW4AAAAAAAPuAAAAFAAAAAAAAAAFcG9vbHMAAAAAAAPqAAAD7gAAABQAAAAAAAAAB21heF9idXkAAAAACwAAAAA=", "AAAAAAAAADhTdG9wcyBuZXcgYnV5cy4gU2VsbGluZyBhbmQgcmV0dXJuaW5nIFVTREMga2VlcCB3b3JraW5nLgAAAApwYXVzZV9idXlzAAAAAAABAAAAAAAAAAZwYXVzZWQAAAAAAAEAAAAA", "AAAAAAAAAAAAAAALYnV5c19wYXVzZWQAAAAAAAAAAAEAAAAB", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEdXNkYwAAABMAAAAAAAAABGNjdHAAAAATAAAAAAAAAAZyZW1vdGUAAAAAB9AAAAAGUmVtb3RlAAAAAAAA", "AAAAAAAAAFpUaGUgcmVtb3RlIGFjY291bnQgb2YgYHVzZXJgOiBhIENSRUFURTIgYWRkcmVzcywgdGhlIHNhbWUgYmVmb3JlIGFuZCBhZnRlciBpdCBpcyBkZXBsb3llZC4AAAAAAA5yZW1vdGVfYWNjb3VudAAAAAAAAQAAAAAAAAAEdXNlcgAAABMAAAABAAAD7gAAABQ="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; usdc: string | Address; cctp: string | Address; remote: Remote }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    buy : this.txFromJson<void>,  sell : this.txFromJson<void>,  admin : this.txFromJson<string>,  asset : this.txFromJson<Asset | null>,  recall : this.txFromJson<void>,  remote : this.txFromJson<Remote>,  set_asset : this.txFromJson<void>,  pause_buys : this.txFromJson<void>,  buys_paused : this.txFromJson<boolean>,  remote_account : this.txFromJson<Uint8Array>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "AssetSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  assetSetEventFilter(topicValues?: { token?: Uint8Array }): string[] {
    return this.spec.eventTopicFilter("AssetSet", topicValues);
  }
  /**
   * Build a topics filter row for the "OrderSent" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  orderSentEventFilter(topicValues?: { user?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OrderSent", topicValues);
  }
  /**
   * Build a topics filter row for the "BuysPaused" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  buysPausedEventFilter(): string[] {
    return this.spec.eventTopicFilter("BuysPaused");
  }
}