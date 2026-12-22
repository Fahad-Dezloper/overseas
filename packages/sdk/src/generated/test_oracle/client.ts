import {Asset, PriceData} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';

export interface Client {
  base(options?: MethodOptions): Promise<AssembledTransaction<Asset>>;
  price(args: { asset: Asset; timestamp: bigint }, options?: MethodOptions): Promise<AssembledTransaction<PriceData | null>>;
  assets(options?: MethodOptions): Promise<AssembledTransaction<Array<Asset>>>;
  decimals(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  lastprice(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<PriceData | null>>;
  resolution(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Write one price per asset for a round. Timestamps must strictly increase per asset.
   */
  set_prices(args: { updates: Array<[Asset, bigint]>; timestamp: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAABAAAAAAAAAAAAAAAC09yYWNsZUVycm9yAAAAAAIAAAAAAAAAEE5vblBvc2l0aXZlUHJpY2UAAAABAAAAAAAAABZUaW1lc3RhbXBOb3RJbmNyZWFzaW5nAAAAAAAC", "AAAAAAAAAAAAAAAEYmFzZQAAAAAAAAABAAAH0AAAAAVBc3NldAAAAA==", "AAAAAAAAAAAAAAAFcHJpY2UAAAAAAAACAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAAAAAAACXRpbWVzdGFtcAAAAAAAAAYAAAABAAAD6AAAB9AAAAAJUHJpY2VEYXRhAAAA", "AAAAAAAAAAAAAAAGYXNzZXRzAAAAAAAAAAAAAQAAA+oAAAfQAAAABUFzc2V0AAAA", "AAAAAAAAAAAAAAAIZGVjaW1hbHMAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAJbGFzdHByaWNlAAAAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAA+gAAAfQAAAACVByaWNlRGF0YQAAAA==", "AAAAAAAAAAAAAAAKcmVzb2x1dGlvbgAAAAAAAAAAAAEAAAAE", "AAAAAAAAAFNXcml0ZSBvbmUgcHJpY2UgcGVyIGFzc2V0IGZvciBhIHJvdW5kLiBUaW1lc3RhbXBzIG11c3Qgc3RyaWN0bHkgaW5jcmVhc2UgcGVyIGFzc2V0LgAAAAAKc2V0X3ByaWNlcwAAAAAAAgAAAAAAAAAHdXBkYXRlcwAAAAPqAAAD7QAAAAIAAAfQAAAABUFzc2V0AAAAAAAACwAAAAAAAAAJdGltZXN0YW1wAAAAAAAABgAAAAA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEYmFzZQAAB9AAAAAFQXNzZXQAAAAAAAAAAAAACGRlY2ltYWxzAAAABAAAAAAAAAAKcmVzb2x1dGlvbgAAAAAABAAAAAA=", "AAAAAgAAAAAAAAAAAAAABUFzc2V0AAAAAAAAAgAAAAEAAAAAAAAAB1N0ZWxsYXIAAAAAAQAAABMAAAABAAAAAAAAAAVPdGhlcgAAAAAAAAEAAAAR", "AAAAAQAAAAAAAAAAAAAACVByaWNlRGF0YQAAAAAAAAIAAAAAAAAABXByaWNlAAAAAAAACwAAAAAAAAAJdGltZXN0YW1wAAAAAAAABg=="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; base: Asset; decimals: number; resolution: number }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    base : this.txFromJson<Asset>,  price : this.txFromJson<PriceData | null>,  assets : this.txFromJson<Array<Asset>>,  decimals : this.txFromJson<number>,  lastprice : this.txFromJson<PriceData | null>,  resolution : this.txFromJson<number>,  set_prices : this.txFromJson<void>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

}