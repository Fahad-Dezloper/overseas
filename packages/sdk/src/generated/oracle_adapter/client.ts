import {Quote, MarketOracle, Source, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  admin(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  /**
   * Latest safe price. Used for liquidations, PnL display and vault valuation.
   */
  quote(args: { market: string }, options?: MethodOptions): Promise<AssembledTransaction<Quote>>;
  market(args: { market: string }, options?: MethodOptions): Promise<AssembledTransaction<MarketOracle>>;
  /**
   * True when the market is open at the current ledger time.
   */
  is_open(args: { market: string }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  set_admin(args: { new_admin: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Add or replace a market's price configuration. Decimals are read from the feeds once here.
   */
  set_market(args: { market: string; primary: Source; check: Array<Source>; strict_check: boolean; max_age: bigint; max_deviation_bps: number; fx_hours: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * First oracle round strictly after `after`. Used to fill orders placed at time `after`.
   */
  quote_after(args: { market: string; after: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Quote>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABVF1b3RlAAAAAAAAAgAAACRBc3NldCBwcmljZSBpbiBVU0Qgd2l0aCAxNCBkZWNpbWFscy4AAAAFcHJpY2UAAAAAAAALAAAAAAAAAAl0aW1lc3RhbXAAAAAAAAAG", "AAAAAQAAAEVPbmUgcHJpY2UgZmVlZDogYSBTRVAtNDAgb3JhY2xlIGNvbnRyYWN0IGFuZCB0aGUgYXNzZXQga2V5IGluc2lkZSBpdC4AAAAAAAAAAAAABlNvdXJjZQAAAAAAAgAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAAAAAAZvcmFjbGUAAAAAABM=", "AAAABQAAAAAAAAAAAAAACU1hcmtldFNldAAAAAAAAAEAAAAKbWFya2V0X3NldAAAAAAAAQAAAAAAAAAGbWFya2V0AAAAAAARAAAAAQAAAAI=", "AAAABAAAAAAAAAAAAAAADEFkYXB0ZXJFcnJvcgAAAAkAAAAAAAAADVVua25vd25NYXJrZXQAAAAAAAABAAAAAAAAAAdOb1ByaWNlAAAAAAIAAAAAAAAABVN0YWxlAAAAAAAAAwAAAAAAAAAJRGV2aWF0aW9uAAAAAAAABAAAAAAAAAAMTWFya2V0Q2xvc2VkAAAABQAAAAAAAAAJQmFkQ29uZmlnAAAAAAAABgAAAAAAAAAGTm90WWV0AAAAAAAHAAAAAAAAAAhPdmVyZmxvdwAAAAgAAAAAAAAAD0Z1dHVyZVRpbWVzdGFtcAAAAAAJ", "AAAAAQAAAAAAAAAAAAAADE1hcmtldE9yYWNsZQAAAAgAAACoT3B0aW9uYWwgc2Vjb25kIGZlZWQgdXNlZCBvbmx5IGFzIGEgc2FuaXR5IGNoZWNrIChlbXB0eSBvciBleGFjdGx5IG9uZSBlbnRyeSkuCkEgVmVjIHJhdGhlciB0aGFuIE9wdGlvbiBiZWNhdXNlIE9wdGlvbjxzdHJ1Y3Q+IGZpZWxkcyBkb24ndCByb3VuZC10cmlwIGluIFNESyB0ZXN0dXRpbHMuAAAABWNoZWNrAAAAAAAD6gAAB9AAAAAGU291cmNlAAAAAAAAAAAADmNoZWNrX2RlY2ltYWxzAAAAAAAEAAAAOUZYIGFuZCBnb2xkOiBjbG9zZWQgRnJpZGF5IDIxOjAwIFVUQyB0byBTdW5kYXkgMjE6MDAgVVRDLgAAAAAAAAhmeF9ob3VycwAAAAEAAAAAAAAAB21heF9hZ2UAAAAABgAAAAAAAAARbWF4X2RldmlhdGlvbl9icHMAAAAAAAAEAAAAAAAAAAdwcmltYXJ5AAAAB9AAAAAGU291cmNlAAAAAAAAAAAAEHByaW1hcnlfZGVjaW1hbHMAAAAEAAAARElmIHRydWUsIGEgbWlzc2luZyBvciBzdGFsZSBjaGVjayBmZWVkIGJsb2NrcyB0cmFkaW5nIChmYWlsIGNsb3NlZCkuAAAADHN0cmljdF9jaGVjawAAAAE=", "AAAAAAAAAAAAAAAFYWRtaW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAAEpMYXRlc3Qgc2FmZSBwcmljZS4gVXNlZCBmb3IgbGlxdWlkYXRpb25zLCBQbkwgZGlzcGxheSBhbmQgdmF1bHQgdmFsdWF0aW9uLgAAAAAABXF1b3RlAAAAAAAAAQAAAAAAAAAGbWFya2V0AAAAAAARAAAAAQAAB9AAAAAFUXVvdGUAAAA=", "AAAAAAAAAAAAAAAGbWFya2V0AAAAAAABAAAAAAAAAAZtYXJrZXQAAAAAABEAAAABAAAH0AAAAAxNYXJrZXRPcmFjbGU=", "AAAAAAAAADhUcnVlIHdoZW4gdGhlIG1hcmtldCBpcyBvcGVuIGF0IHRoZSBjdXJyZW50IGxlZGdlciB0aW1lLgAAAAdpc19vcGVuAAAAAAEAAAAAAAAABm1hcmtldAAAAAAAEQAAAAEAAAAB", "AAAAAAAAAAAAAAAJc2V0X2FkbWluAAAAAAAAAQAAAAAAAAAJbmV3X2FkbWluAAAAAAAAEwAAAAA=", "AAAAAAAAAFpBZGQgb3IgcmVwbGFjZSBhIG1hcmtldCdzIHByaWNlIGNvbmZpZ3VyYXRpb24uIERlY2ltYWxzIGFyZSByZWFkIGZyb20gdGhlIGZlZWRzIG9uY2UgaGVyZS4AAAAAAApzZXRfbWFya2V0AAAAAAAHAAAAAAAAAAZtYXJrZXQAAAAAABEAAAAAAAAAB3ByaW1hcnkAAAAH0AAAAAZTb3VyY2UAAAAAAAAAAAAFY2hlY2sAAAAAAAPqAAAH0AAAAAZTb3VyY2UAAAAAAAAAAAAMc3RyaWN0X2NoZWNrAAAAAQAAAAAAAAAHbWF4X2FnZQAAAAAGAAAAAAAAABFtYXhfZGV2aWF0aW9uX2JwcwAAAAAAAAQAAAAAAAAACGZ4X2hvdXJzAAAAAQAAAAA=", "AAAAAAAAAFZGaXJzdCBvcmFjbGUgcm91bmQgc3RyaWN0bHkgYWZ0ZXIgYGFmdGVyYC4gVXNlZCB0byBmaWxsIG9yZGVycyBwbGFjZWQgYXQgdGltZSBgYWZ0ZXJgLgAAAAAAC3F1b3RlX2FmdGVyAAAAAAIAAAAAAAAABm1hcmtldAAAAAAAEQAAAAAAAAAFYWZ0ZXIAAAAAAAAGAAAAAQAAB9AAAAAFUXVvdGUAAAA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABWFkbWluAAAAAAAAEwAAAAA=", "AAAAAgAAAAAAAAAAAAAABUFzc2V0AAAAAAAAAgAAAAEAAAAAAAAAB1N0ZWxsYXIAAAAAAQAAABMAAAABAAAAAAAAAAVPdGhlcgAAAAAAAAEAAAAR"]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    admin : this.txFromJson<string>,  quote : this.txFromJson<Quote>,  market : this.txFromJson<MarketOracle>,  is_open : this.txFromJson<boolean>,  set_admin : this.txFromJson<void>,  set_market : this.txFromJson<void>,  quote_after : this.txFromJson<Quote>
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
   * Build a topics filter row for the "MarketSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  marketSetEventFilter(topicValues?: { market?: string }): string[] {
    return this.spec.eventTopicFilter("MarketSet", topicValues);
  }
}