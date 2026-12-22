import {Leg, TokenConfig, Config, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Swap exactly `amount_in` of `token_in`. One side must be USDC. Returns the amount received.
   */
  swap(args: { user: string | Address; token_in: string | Address; token_out: string | Address; amount_in: bigint; min_out: bigint; legs: Array<Leg>; deadline: bigint; allow_unchecked: boolean }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  token(args: { token: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<TokenConfig | null>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<Config>>;
  set_admin(args: { new_admin: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_token(args: { token: string | Address; market: string | null; max_gap_bps: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_paused(args: { paused: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  remove_token(args: { token: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAgAAACNQYXJ0IG9mIGFuIG9yZGVyIHNlbnQgdG8gb25lIHZlbnVlLgAAAAAAAAAAA0xlZwAAAAACAAAAAQAAACtBbW91bnQgaW4sIHRva2VuIHBhdGggZnJvbSBpbnB1dCB0byBvdXRwdXQuAAAAAAhTb3Jvc3dhcAAAAAIAAAALAAAD6gAAABMAAAABAAAAMEFtb3VudCBpbiwgcG9vbCBob3BzIGVuZGluZyBhdCB0aGUgb3V0cHV0IHRva2VuLgAAAAhBcXVhcml1cwAAAAIAAAALAAAD6gAAA+0AAAADAAAD6gAAABMAAAPuAAAAIAAAABM=", "AAAAAQAAACBXaGF0IG9uZSBsZWcgYWN0dWFsbHkgZGVsaXZlcmVkLgAAAAAAAAAERmlsbAAAAAMAAAAAAAAACWFtb3VudF9pbgAAAAAAAAsAAAAAAAAACmFtb3VudF9vdXQAAAAAAAsAAAAAAAAABXZlbnVlAAAAAAAAEQ==", "AAAAAQAAAAAAAAAAAAAABkNvbmZpZwAAAAAABgAAAAAAAAAHYWRhcHRlcgAAAAATAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAACGFxdWFyaXVzAAAAEwAAAAAAAAAGcGF1c2VkAAAAAAABAAAAAAAAAAhzb3Jvc3dhcAAAABMAAAAAAAAABHVzZGMAAAAT", "AAAABQAAAAAAAAAAAAAAB1N3YXBwZWQAAAAAAQAAAARzd2FwAAAACAAAAAAAAAAEdXNlcgAAABMAAAABAAAAAAAAAAh0b2tlbl9pbgAAABMAAAABAAAAAAAAAAl0b2tlbl9vdXQAAAAAAAATAAAAAQAAAAAAAAAJYW1vdW50X2luAAAAAAAACwAAAAAAAAAAAAAACmFtb3VudF9vdXQAAAAAAAsAAAAAAAAAAAAAAAdtaW5fb3V0AAAAAAsAAAAAAAAATk9yYWNsZSBwcmljZSB1c2VkIGZvciB0aGUgY2hlY2ssIDE0IGRlY2ltYWxzOyAwIHdoZW4gdGhlIHN3YXAgd2FzIG5vdCBjaGVja2VkLgAAAAAADG9yYWNsZV9wcmljZQAAAAsAAAAAAAAAAAAAAAVmaWxscwAAAAAAA+oAAAfQAAAABEZpbGwAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACFRva2VuU2V0AAAAAQAAAAl0b2tlbl9zZXQAAAAAAAACAAAAAAAAAAV0b2tlbgAAAAAAABMAAAABAAAAAAAAAAZsaXN0ZWQAAAAAAAEAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAACVBhdXNlZFNldAAAAAAAAAEAAAAGcGF1c2VkAAAAAAABAAAAAAAAAAZwYXVzZWQAAAAAAAEAAAAAAAAAAg==", "AAAABAAAAF5Db2RlcyBzdGFydCBhdCA5MDA6IEFxdWFyaXVzIHVzZXMgMXh4LCAyeHggYW5kIDJ4eHgsIHRoZSBleGNoYW5nZSAxeHgsIHRoZSBvcmFjbGUgYWRhcHRlciAxLTkuAAAAAAAAAAAAC1JvdXRlckVycm9yAAAAAAsAAAAAAAAABlBhdXNlZAAAAAADhAAAAAAAAAAHRXhwaXJlZAAAAAOFAAAAAAAAAAlCYWRBbW91bnQAAAAAAAOGAAAAAAAAAAhCYWRSb3V0ZQAAA4cAAAAAAAAADlRva2VuTm90TGlzdGVkAAAAAAOIAAAAAAAAAAlCYWRDb25maWcAAAAAAAOJAAAAAAAAAAxCZWxvd01pbmltdW0AAAOKAAAAAAAAAAtCZWxvd09yYWNsZQAAAAOLAAAAAAAAABFPcmFjbGVVbmF2YWlsYWJsZQAAAAAAA4wAAAAAAAAADUlucHV0Tm90U3BlbnQAAAAAAAONAAAAAAAAAAhPdmVyZmxvdwAAA44=", "AAAAAQAAAAAAAAAAAAAAC1Rva2VuQ29uZmlnAAAAAAMAAAAAAAAACGRlY2ltYWxzAAAABAAAAFFPcmFjbGUgYWRhcHRlciBtYXJrZXQgdGhhdCBwcmljZXMgb25lIHdob2xlIHRva2VuIGluIFVTRC4gTm9uZTogdGhlcmUgaXMgbm8gZmVlZC4AAAAAAAAGbWFya2V0AAAAAAPoAAAAEQAAADFIb3cgZmFyIGJlbG93IHRoZSBvcmFjbGUgdmFsdWUgYSBzd2FwIG1heSBzZXR0bGUuAAAAAAAAC21heF9nYXBfYnBzAAAAAAQ=", "AAAAAAAAAFtTd2FwIGV4YWN0bHkgYGFtb3VudF9pbmAgb2YgYHRva2VuX2luYC4gT25lIHNpZGUgbXVzdCBiZSBVU0RDLiBSZXR1cm5zIHRoZSBhbW91bnQgcmVjZWl2ZWQuAAAAAARzd2FwAAAACAAAAAAAAAAEdXNlcgAAABMAAAAAAAAACHRva2VuX2luAAAAEwAAAAAAAAAJdG9rZW5fb3V0AAAAAAAAEwAAAAAAAAAJYW1vdW50X2luAAAAAAAACwAAAAAAAAAHbWluX291dAAAAAALAAAAAAAAAARsZWdzAAAD6gAAB9AAAAADTGVnAAAAAAAAAAAIZGVhZGxpbmUAAAAGAAAAAAAAAA9hbGxvd191bmNoZWNrZWQAAAAAAQAAAAEAAAAL", "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAABAAAAAAAAAAV0b2tlbgAAAAAAABMAAAABAAAD6AAAB9AAAAALVG9rZW5Db25maWcA", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAGQ29uZmlnAAA=", "AAAAAAAAAAAAAAAJc2V0X2FkbWluAAAAAAAAAQAAAAAAAAAJbmV3X2FkbWluAAAAAAAAEwAAAAA=", "AAAAAAAAAAAAAAAJc2V0X3Rva2VuAAAAAAAAAwAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAAAAAAZtYXJrZXQAAAAAA+gAAAARAAAAAAAAAAttYXhfZ2FwX2JwcwAAAAAEAAAAAA==", "AAAAAAAAAAAAAAAKc2V0X3BhdXNlZAAAAAAAAQAAAAAAAAAGcGF1c2VkAAAAAAABAAAAAA==", "AAAAAAAAAAAAAAAMcmVtb3ZlX3Rva2VuAAAAAQAAAAAAAAAFdG9rZW4AAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAUAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEdXNkYwAAABMAAAAAAAAAB2FkYXB0ZXIAAAAAEwAAAAAAAAAIc29yb3N3YXAAAAATAAAAAAAAAAhhcXVhcml1cwAAABMAAAAA"]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; usdc: string | Address; adapter: string | Address; soroswap: string | Address; aquarius: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    swap : this.txFromJson<bigint>,  token : this.txFromJson<TokenConfig | null>,  config : this.txFromJson<Config>,  set_admin : this.txFromJson<void>,  set_token : this.txFromJson<void>,  set_paused : this.txFromJson<void>,  remove_token : this.txFromJson<void>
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
   * Build a topics filter row for the "Swapped" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  swappedEventFilter(topicValues?: { user?: string | Address; token_in?: string | Address; token_out?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Swapped", topicValues);
  }
  /**
   * Build a topics filter row for the "TokenSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  tokenSetEventFilter(topicValues?: { token?: string | Address }): string[] {
    return this.spec.eventTopicFilter("TokenSet", topicValues);
  }
  /**
   * Build a topics filter row for the "PausedSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  pausedSetEventFilter(): string[] {
    return this.spec.eventTopicFilter("PausedSet");
  }
}