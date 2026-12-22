import {Order, Error, VaultInfo, Config, Health, MarketConfig, Balances, Position, OpenResult, MarketState, CloseResult, PositionFees, PendingWithdrawal, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  order(args: { order_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Order, Error>>>;
  vault(options?: MethodOptions): Promise<AssembledTransaction<Result<VaultInfo, Error>>>;
  config(options?: MethodOptions): Promise<AssembledTransaction<Config>>;
  /**
   * Equity, fees and maintenance margin of a position at the latest oracle price.
   */
  health(args: { position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Health, Error>>>;
  market(args: { market: string }, options?: MethodOptions): Promise<AssembledTransaction<Result<MarketConfig, Error>>>;
  shares(args: { owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Deposit USDC into the vault; returns the LP shares minted.
   */
  deposit(args: { from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  markets(options?: MethodOptions): Promise<AssembledTransaction<Array<string>>>;
  balances(options?: MethodOptions): Promise<AssembledTransaction<Balances>>;
  position(args: { position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Position, Error>>>;
  /**
   * Redeem queued shares after the cooldown; returns the USDC paid out.
   */
  withdraw(args: { owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  is_paused(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  /**
   * Liquidate an under-margined position (anyone); returns the liquidator's reward.
   */
  liquidate(args: { liquidator: string | Address; position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Hand over the admin role; both the current and the new admin must sign.
   */
  set_admin(args: { new_admin: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Add or update a market (admin). The market must exist in the oracle adapter.
   */
  set_market(args: { market: string; cfg: MarketConfig }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Global parameters (admin).
   */
  set_params(args: { protocol_fee_bps: number; exec_fee: bigint; withdraw_cooldown: bigint; order_expiry: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Pause new risk: deposits and new positions. Closing, liquidations and withdrawals continue.
   */
  set_paused(args: { paused: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Withdraw an expired close request whose fill round is unavailable (trader only).
   */
  cancel_close(args: { position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Refund an expired order whose fill round is unavailable (trader only).
   */
  cancel_order(args: { order_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Fill or refund an order (anyone). The executor receives the execution fee.
   */
  execute_open(args: { executor: string | Address; order_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<OpenResult, Error>>>;
  /**
   * Market state with borrow and funding indices accrued to now.
   */
  market_state(args: { market: string }, options?: MethodOptions): Promise<AssembledTransaction<Result<MarketState, Error>>>;
  /**
   * Request a new position. Escrows `collateral` plus the execution fee; the order fills at the
   * first oracle round after this call. `tp`/`sl` are optional trigger prices (0 = unset).
   */
  request_open(args: { trader: string | Address; market: string; is_long: boolean; collateral: bigint; size: bigint; acceptable_price: bigint; tp: bigint; sl: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Set or clear take-profit / stop-loss prices (trader only, 0 = unset).
   */
  set_triggers(args: { position_id: bigint; tp: bigint; sl: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Fill a close request (anyone). The executor receives the execution fee.
   */
  execute_close(args: { executor: string | Address; position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<CloseResult, Error>>>;
  /**
   * Borrow and funding fees a position owes right now.
   */
  position_fees(args: { position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<PositionFees, Error>>>;
  /**
   * Request closing a position at the next oracle round. `acceptable_price` 0 = no limit.
   */
  request_close(args: { position_id: bigint; acceptable_price: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Return queued shares to the owner's balance.
   */
  cancel_withdraw(args: { owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Close a position whose TP or SL was crossed (anyone); returns the trader's payout.
   */
  execute_trigger(args: { executor: string | Address; position_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Queue shares for withdrawal; returns the time after which `withdraw` succeeds.
   */
  request_withdraw(args: { owner: string | Address; shares: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  set_fee_recipient(args: { recipient: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Queued withdrawal of `owner`: empty or exactly one entry.
   */
  pending_withdrawal(args: { owner: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Array<PendingWithdrawal>>>;
  /**
   * Send accrued protocol fees to the fee recipient (fee recipient signs).
   */
  claim_protocol_fees(options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABkhlYWx0aAAAAAAABwAAAAAAAAAKYm9ycm93X2ZlZQAAAAAACwAAAChjb2xsYXRlcmFsICsgcG5sIOKIkiBib3Jyb3cg4oiSIGZ1bmRpbmcuAAAABmVxdWl0eQAAAAAACwAAAAAAAAALZnVuZGluZ19mZWUAAAAACwAAAAAAAAAMbGlxdWlkYXRhYmxlAAAAAQAAABtzaXplIMOXIG1haW50ZW5hbmNlIG1hcmdpbi4AAAAAC21haW50ZW5hbmNlAAAAAAsAAAAAAAAAA3BubAAAAAALAAAAJ0xhdGVzdCBvcmFjbGUgcHJpY2UgdXNlZCBmb3IgdGhlIGNoZWNrLgAAAAAFcHJpY2UAAAAAAAAL", "AAAAAAAAAAAAAAAFb3JkZXIAAAAAAAABAAAAAAAAAAhvcmRlcl9pZAAAAAYAAAABAAAD6QAAB9AAAAAFT3JkZXIAAAAAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAFdmF1bHQAAAAAAAAAAAAAAQAAA+kAAAfQAAAACVZhdWx0SW5mbwAAAAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAAAAAAAGY29uZmlnAAAAAAAAAAAAAQAAB9AAAAAGQ29uZmlnAAA=", "AAAAAAAAAE1FcXVpdHksIGZlZXMgYW5kIG1haW50ZW5hbmNlIG1hcmdpbiBvZiBhIHBvc2l0aW9uIGF0IHRoZSBsYXRlc3Qgb3JhY2xlIHByaWNlLgAAAAAAAAZoZWFsdGgAAAAAAAEAAAAAAAAAC3Bvc2l0aW9uX2lkAAAAAAYAAAABAAAD6QAAB9AAAAAGSGVhbHRoAAAAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAGbWFya2V0AAAAAAABAAAAAAAAAAZtYXJrZXQAAAAAABEAAAABAAAD6QAAB9AAAAAMTWFya2V0Q29uZmlnAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAAAAAAAGc2hhcmVzAAAAAAABAAAAAAAAAAVvd25lcgAAAAAAABMAAAABAAAACw==", "AAAAAAAAADpEZXBvc2l0IFVTREMgaW50byB0aGUgdmF1bHQ7IHJldHVybnMgdGhlIExQIHNoYXJlcyBtaW50ZWQuAAAAAAAHZGVwb3NpdAAAAAACAAAAAAAAAARmcm9tAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAAAAAAAHbWFya2V0cwAAAAAAAAAAAQAAA+oAAAAR", "AAAAAAAAAAAAAAAIYmFsYW5jZXMAAAAAAAAAAQAAB9AAAAAIQmFsYW5jZXM=", "AAAAAAAAAAAAAAAIcG9zaXRpb24AAAABAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAQAAA+kAAAfQAAAACFBvc2l0aW9uAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAENSZWRlZW0gcXVldWVkIHNoYXJlcyBhZnRlciB0aGUgY29vbGRvd247IHJldHVybnMgdGhlIFVTREMgcGFpZCBvdXQuAAAAAAh3aXRoZHJhdwAAAAEAAAAAAAAABW93bmVyAAAAAAAAEwAAAAEAAAPpAAAACwAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAAAAAAAJaXNfcGF1c2VkAAAAAAAAAAAAAAEAAAAB", "AAAAAAAAAE9MaXF1aWRhdGUgYW4gdW5kZXItbWFyZ2luZWQgcG9zaXRpb24gKGFueW9uZSk7IHJldHVybnMgdGhlIGxpcXVpZGF0b3IncyByZXdhcmQuAAAAAAlsaXF1aWRhdGUAAAAAAAACAAAAAAAAAApsaXF1aWRhdG9yAAAAAAATAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAEdIYW5kIG92ZXIgdGhlIGFkbWluIHJvbGU7IGJvdGggdGhlIGN1cnJlbnQgYW5kIHRoZSBuZXcgYWRtaW4gbXVzdCBzaWduLgAAAAAJc2V0X2FkbWluAAAAAAAAAQAAAAAAAAAJbmV3X2FkbWluAAAAAAAAEwAAAAA=", "AAAAAAAAAExBZGQgb3IgdXBkYXRlIGEgbWFya2V0IChhZG1pbikuIFRoZSBtYXJrZXQgbXVzdCBleGlzdCBpbiB0aGUgb3JhY2xlIGFkYXB0ZXIuAAAACnNldF9tYXJrZXQAAAAAAAIAAAAAAAAABm1hcmtldAAAAAAAEQAAAAAAAAADY2ZnAAAAB9AAAAAMTWFya2V0Q29uZmlnAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAABpHbG9iYWwgcGFyYW1ldGVycyAoYWRtaW4pLgAAAAAACnNldF9wYXJhbXMAAAAAAAQAAAAAAAAAEHByb3RvY29sX2ZlZV9icHMAAAAEAAAAAAAAAAhleGVjX2ZlZQAAAAsAAAAAAAAAEXdpdGhkcmF3X2Nvb2xkb3duAAAAAAAABgAAAAAAAAAMb3JkZXJfZXhwaXJ5AAAABgAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAFtQYXVzZSBuZXcgcmlzazogZGVwb3NpdHMgYW5kIG5ldyBwb3NpdGlvbnMuIENsb3NpbmcsIGxpcXVpZGF0aW9ucyBhbmQgd2l0aGRyYXdhbHMgY29udGludWUuAAAAAApzZXRfcGF1c2VkAAAAAAABAAAAAAAAAAZwYXVzZWQAAAAAAAEAAAAA", "AAAAAAAAAFBXaXRoZHJhdyBhbiBleHBpcmVkIGNsb3NlIHJlcXVlc3Qgd2hvc2UgZmlsbCByb3VuZCBpcyB1bmF2YWlsYWJsZSAodHJhZGVyIG9ubHkpLgAAAAxjYW5jZWxfY2xvc2UAAAABAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAEZSZWZ1bmQgYW4gZXhwaXJlZCBvcmRlciB3aG9zZSBmaWxsIHJvdW5kIGlzIHVuYXZhaWxhYmxlICh0cmFkZXIgb25seSkuAAAAAAAMY2FuY2VsX29yZGVyAAAAAQAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAEpGaWxsIG9yIHJlZnVuZCBhbiBvcmRlciAoYW55b25lKS4gVGhlIGV4ZWN1dG9yIHJlY2VpdmVzIHRoZSBleGVjdXRpb24gZmVlLgAAAAAADGV4ZWN1dGVfb3BlbgAAAAIAAAAAAAAACGV4ZWN1dG9yAAAAEwAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAQAAA+kAAAfQAAAACk9wZW5SZXN1bHQAAAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAADxNYXJrZXQgc3RhdGUgd2l0aCBib3Jyb3cgYW5kIGZ1bmRpbmcgaW5kaWNlcyBhY2NydWVkIHRvIG5vdy4AAAAMbWFya2V0X3N0YXRlAAAAAQAAAAAAAAAGbWFya2V0AAAAAAARAAAAAQAAA+kAAAfQAAAAC01hcmtldFN0YXRlAAAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAALJSZXF1ZXN0IGEgbmV3IHBvc2l0aW9uLiBFc2Nyb3dzIGBjb2xsYXRlcmFsYCBwbHVzIHRoZSBleGVjdXRpb24gZmVlOyB0aGUgb3JkZXIgZmlsbHMgYXQgdGhlCmZpcnN0IG9yYWNsZSByb3VuZCBhZnRlciB0aGlzIGNhbGwuIGB0cGAvYHNsYCBhcmUgb3B0aW9uYWwgdHJpZ2dlciBwcmljZXMgKDAgPSB1bnNldCkuAAAAAAAMcmVxdWVzdF9vcGVuAAAACAAAAAAAAAAGdHJhZGVyAAAAAAATAAAAAAAAAAZtYXJrZXQAAAAAABEAAAAAAAAAB2lzX2xvbmcAAAAAAQAAAAAAAAAKY29sbGF0ZXJhbAAAAAAACwAAAAAAAAAEc2l6ZQAAAAsAAAAAAAAAEGFjY2VwdGFibGVfcHJpY2UAAAALAAAAAAAAAAJ0cAAAAAAACwAAAAAAAAACc2wAAAAAAAsAAAABAAAD6QAAAAYAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAEVTZXQgb3IgY2xlYXIgdGFrZS1wcm9maXQgLyBzdG9wLWxvc3MgcHJpY2VzICh0cmFkZXIgb25seSwgMCA9IHVuc2V0KS4AAAAAAAAMc2V0X3RyaWdnZXJzAAAAAwAAAAAAAAALcG9zaXRpb25faWQAAAAABgAAAAAAAAACdHAAAAAAAAsAAAAAAAAAAnNsAAAAAAALAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEdXNkYwAAABMAAAAAAAAAB2FkYXB0ZXIAAAAAEwAAAAA=", "AAAAAAAAAEdGaWxsIGEgY2xvc2UgcmVxdWVzdCAoYW55b25lKS4gVGhlIGV4ZWN1dG9yIHJlY2VpdmVzIHRoZSBleGVjdXRpb24gZmVlLgAAAAANZXhlY3V0ZV9jbG9zZQAAAAAAAAIAAAAAAAAACGV4ZWN1dG9yAAAAEwAAAAAAAAALcG9zaXRpb25faWQAAAAABgAAAAEAAAPpAAAH0AAAAAtDbG9zZVJlc3VsdAAAAAfQAAAABUVycm9yAAAA", "AAAAAAAAADJCb3Jyb3cgYW5kIGZ1bmRpbmcgZmVlcyBhIHBvc2l0aW9uIG93ZXMgcmlnaHQgbm93LgAAAAAADXBvc2l0aW9uX2ZlZXMAAAAAAAABAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAQAAA+kAAAfQAAAADFBvc2l0aW9uRmVlcwAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAFVSZXF1ZXN0IGNsb3NpbmcgYSBwb3NpdGlvbiBhdCB0aGUgbmV4dCBvcmFjbGUgcm91bmQuIGBhY2NlcHRhYmxlX3ByaWNlYCAwID0gbm8gbGltaXQuAAAAAAAADXJlcXVlc3RfY2xvc2UAAAAAAAACAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAAAAABBhY2NlcHRhYmxlX3ByaWNlAAAACwAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAACxSZXR1cm4gcXVldWVkIHNoYXJlcyB0byB0aGUgb3duZXIncyBiYWxhbmNlLgAAAA9jYW5jZWxfd2l0aGRyYXcAAAAAAQAAAAAAAAAFb3duZXIAAAAAAAATAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAFJDbG9zZSBhIHBvc2l0aW9uIHdob3NlIFRQIG9yIFNMIHdhcyBjcm9zc2VkIChhbnlvbmUpOyByZXR1cm5zIHRoZSB0cmFkZXIncyBwYXlvdXQuAAAAAAAPZXhlY3V0ZV90cmlnZ2VyAAAAAAIAAAAAAAAACGV4ZWN1dG9yAAAAEwAAAAAAAAALcG9zaXRpb25faWQAAAAABgAAAAEAAAPpAAAACwAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAE5RdWV1ZSBzaGFyZXMgZm9yIHdpdGhkcmF3YWw7IHJldHVybnMgdGhlIHRpbWUgYWZ0ZXIgd2hpY2ggYHdpdGhkcmF3YCBzdWNjZWVkcy4AAAAAABByZXF1ZXN0X3dpdGhkcmF3AAAAAgAAAAAAAAAFb3duZXIAAAAAAAATAAAAAAAAAAZzaGFyZXMAAAAAAAsAAAABAAAD6QAAAAYAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAARc2V0X2ZlZV9yZWNpcGllbnQAAAAAAAABAAAAAAAAAAlyZWNpcGllbnQAAAAAAAATAAAAAA==", "AAAAAAAAADlRdWV1ZWQgd2l0aGRyYXdhbCBvZiBgb3duZXJgOiBlbXB0eSBvciBleGFjdGx5IG9uZSBlbnRyeS4AAAAAAAAScGVuZGluZ193aXRoZHJhd2FsAAAAAAABAAAAAAAAAAVvd25lcgAAAAAAABMAAAABAAAD6gAAB9AAAAARUGVuZGluZ1dpdGhkcmF3YWwAAAA=", "AAAAAAAAAEZTZW5kIGFjY3J1ZWQgcHJvdG9jb2wgZmVlcyB0byB0aGUgZmVlIHJlY2lwaWVudCAoZmVlIHJlY2lwaWVudCBzaWducykuAAAAAAATY2xhaW1fcHJvdG9jb2xfZmVlcwAAAAAAAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAQAAAAAAAAAAAAAADFBvc2l0aW9uRmVlcwAAAAIAAAAYQm9ycm93IGZlZSBvd2VkICjiiaUgMCkuAAAABmJvcnJvdwAAAAAACwAAADtGdW5kaW5nIG93ZWQ7IG5lZ2F0aXZlIG1lYW5zIHRoZSBwb3NpdGlvbiByZWNlaXZlcyBmdW5kaW5nLgAAAAAHZnVuZGluZwAAAAAL", "AAAAAQAAAAAAAAAAAAAACVZhdWx0SW5mbwAAAAAAAAUAAAAAAAAABmFzc2V0cwAAAAAACwAAAAAAAAADbmF2AAAAAAsAAAAAAAAACHJlc2VydmVkAAAACwAAAAAAAAAMdG90YWxfc2hhcmVzAAAACwAAAEtVbnJlYWxpc2VkIFBuTCBvZiBhbGwgdHJhZGVycyBhcyBjb3VudGVkIGluIE5BViAocG9zaXRpdmU6IHRyYWRlcnMgYXJlIHVwKS4AAAAACnRyYWRlcl9wbmwAAAAAAAs=", "AAAABAAAAKpDb2RlcyBzdGFydCBhdCAxMDAgc28gdGhleSBuZXZlciBjb2xsaWRlIHdpdGggb3JhY2xlIGFkYXB0ZXIgZXJyb3JzICgxLTkpLCB3aGljaCBwcm9wYWdhdGUKdW5jaGFuZ2VkIHdoZW4gYSBwcmljZSBpcyB1bmF2YWlsYWJsZSAoZS5nLiBgTm90WWV0YCwgYFN0YWxlYCwgYE1hcmtldENsb3NlZGApLgAAAAAAAAAAAAVFcnJvcgAAAAAAABYAAAAAAAAADUludmFsaWRBbW91bnQAAAAAAABkAAAAAAAAAAhPdmVyZmxvdwAAAGUAAAAAAAAABlBhdXNlZAAAAAAAZgAAAAAAAAATTm9QZW5kaW5nV2l0aGRyYXdhbAAAAABnAAAAAAAAAA5Db29sZG93bkFjdGl2ZQAAAAAAaAAAAAAAAAASSW5zdWZmaWNpZW50U2hhcmVzAAAAAABpAAAAAAAAABVJbnN1ZmZpY2llbnRMaXF1aWRpdHkAAAAAAABqAAAAAAAAAA5WYXVsdEluc29sdmVudAAAAAAAawAAAAAAAAAJQmFkQ29uZmlnAAAAAAAAbAAAAAAAAAANVW5rbm93bk1hcmtldAAAAAAAAG0AAAAAAAAADk1hcmtldERpc2FibGVkAAAAAABuAAAAAAAAAA1PcmRlck5vdEZvdW5kAAAAAAAAbwAAAAAAAAAQUG9zaXRpb25Ob3RGb3VuZAAAAHAAAAAAAAAAD0xldmVyYWdlVG9vSGlnaAAAAABxAAAAAAAAABBDb2xsYXRlcmFsVG9vTG93AAAAcgAAAAAAAAAPT3BlbkludGVyZXN0Q2FwAAAAAHMAAAAAAAAACk5vdEV4cGlyZWQAAAAAAHQAAAAAAAAAD1N0aWxsRXhlY3V0YWJsZQAAAAB1AAAAAAAAABVDbG9zZUFscmVhZHlSZXF1ZXN0ZWQAAAAAAAB2AAAAAAAAABBOb0Nsb3NlUmVxdWVzdGVkAAAAdwAAAAAAAAAPTm90TGlxdWlkYXRhYmxlAAAAAHgAAAAAAAAADE5vdFRyaWdnZXJlZAAAAHk=", "AAAABQAAAAAAAAAAAAAAB0RlcG9zaXQAAAAAAQAAAAdkZXBvc2l0AAAAAAMAAAAAAAAABW93bmVyAAAAAAAAEwAAAAEAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAAAAAABnNoYXJlcwAAAAAACwAAAAAAAAAC", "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", "AAAABQAAAAAAAAAAAAAADlBvc2l0aW9uT3BlbmVkAAAAAAABAAAABG9wZW4AAAAKAAAAAAAAAAZ0cmFkZXIAAAAAABMAAAABAAAAAAAAAAZtYXJrZXQAAAAAABEAAAABAAAAAAAAAAtwb3NpdGlvbl9pZAAAAAAGAAAAAAAAAAAAAAAIb3JkZXJfaWQAAAAGAAAAAAAAAAAAAAAHaXNfbG9uZwAAAAABAAAAAAAAAAAAAAAEc2l6ZQAAAAsAAAAAAAAAAAAAAApjb2xsYXRlcmFsAAAAAAALAAAAAAAAAAAAAAALZW50cnlfcHJpY2UAAAAACwAAAAAAAAAAAAAACG9wZW5fZmVlAAAACwAAAAAAAAAAAAAACW9yYWNsZV90cwAAAAAAAAYAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAEVdpdGhkcmF3Q2FuY2VsbGVkAAAAAAAAAQAAAA93aXRoZHJhd19jYW5jZWwAAAAAAgAAAAAAAAAFb3duZXIAAAAAAAATAAAAAQAAAAAAAAAGc2hhcmVzAAAAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAAEVdpdGhkcmF3UmVxdWVzdGVkAAAAAAAAAQAAAAx3aXRoZHJhd19yZXEAAAADAAAAAAAAAAVvd25lcgAAAAAAABMAAAABAAAAAAAAAAZzaGFyZXMAAAAAAAsAAAAAAAAAAAAAAAl1bmxvY2tfYXQAAAAAAAAGAAAAAAAAAAI=", "AAAAAQAAAAAAAAAAAAAADE1hcmtldENvbmZpZwAAAAwAAABFQm9ycm93IGZlZSBwZXIgc2Vjb25kIGF0IDEwMCUgdXRpbGlzYXRpb24gb2YgdGhlIE9JIGNhcHMsIFJBVEVfU0NBTEUuAAAAAAAAC2JvcnJvd19yYXRlAAAAAAsAAAAAAAAADWNsb3NlX2ZlZV9icHMAAAAAAAAEAAAAO05ldyBwb3NpdGlvbnMgYWxsb3dlZC4gQ2xvc2luZyBhbmQgbGlxdWlkYXRpb24gYWx3YXlzIHdvcmsuAAAAAAdlbmFibGVkAAAAAAEAAABBRnVuZGluZyBwZXIgc2Vjb25kIGF0IDEwMCUgc2tldyAoYWxsIE9JIG9uIG9uZSBzaWRlKSwgUkFURV9TQ0FMRS4AAAAAAAAOZnVuZGluZ19mYWN0b3IAAAAAAAsAAABIUGFpZCB0byB0aGUgbGlxdWlkYXRvciBvdXQgb2YgdGhlIHBvc2l0aW9uJ3MgY29sbGF0ZXJhbCwgYXMgYnBzIG9mIHNpemUuAAAAE2xpcXVpZGF0aW9uX2ZlZV9icHMAAAAABAAAADlMaXF1aWRhdGFibGUgd2hlbiBlcXVpdHkgPCBzaXplICogbWFpbnRlbmFuY2VfbWFyZ2luX2Jwcy4AAAAAAAAWbWFpbnRlbmFuY2VfbWFyZ2luX2JwcwAAAAAABAAAAD9NYXhpbXVtIHNpemUgLyBjb2xsYXRlcmFsLCBhcyBhIHdob2xlIG11bHRpcGxlIChlLmcuIDI1ID0gMjV4KS4AAAAADG1heF9sZXZlcmFnZQAAAAQAAAAkT3Blbi1pbnRlcmVzdCBjYXBzIGluIFVTREMgbm90aW9uYWwuAAAAC21heF9vaV9sb25nAAAAAAsAAAAAAAAADG1heF9vaV9zaG9ydAAAAAsAAAA2TWF4aW11bSBwcm9maXQgcGVyIHBvc2l0aW9uLCBhcyBicHMgb2YgaXRzIGNvbGxhdGVyYWwuAAAAAAAObWF4X3Byb2ZpdF9icHMAAAAAAAQAAAA6TWluaW11bSBjb2xsYXRlcmFsIHBlciBwb3NpdGlvbiBhZnRlciB0aGUgb3BlbiBmZWUgKFVTREMpLgAAAAAADm1pbl9jb2xsYXRlcmFsAAAAAAALAAAAAAAAAAxvcGVuX2ZlZV9icHMAAAAE", "AAAAAgAAAAAAAAAAAAAACk9wZW5SZXN1bHQAAAAAAAIAAAABAAAAAAAAAAZPcGVuZWQAAAAAAAEAAAAGAAAAAQAAAAAAAAAIUmVmdW5kZWQAAAABAAAABA==", "AAAAAQAAADhBZ2dyZWdhdGUgb2YgYWxsIG9wZW4gcG9zaXRpb25zIG9uIG9uZSBzaWRlIG9mIGEgbWFya2V0LgAAAAAAAAAEU2lkZQAAAAQAAAApVG90YWwgY29sbGF0ZXJhbCBvZiB0aGUgc2lkZSdzIHBvc2l0aW9ucy4AAAAAAAAKY29sbGF0ZXJhbAAAAAAACwAAAC5Ub3RhbCBjYXBwZWQgcHJvZml0IHRoZSBzaWRlIGNhbiBldmVyIGJlIHBhaWQuAAAAAAAKbWF4X3Byb2ZpdAAAAAAACwAAABZUb3RhbCBub3Rpb25hbCAoVVNEQykuAAAAAAAEc2l6ZQAAAAsAAABdU3VtIG9mIHNpemVfaSAqIFBSSUNFX1NDQUxFIC8gZW50cnlfaS4gU2lkZSBQbkwgYXQgcHJpY2UgcCBpcyB1bml0cyAqIHAgLyBQUklDRV9TQ0FMRSAtIHNpemUuAAAAAAAABXVuaXRzAAAAAAAACw==", "AAAAAQAAAEBBIHJlcXVlc3QgdG8gb3BlbiBhIHBvc2l0aW9uLCB3YWl0aW5nIGZvciB0aGUgbmV4dCBvcmFjbGUgcm91bmQuAAAAAAAAAAVPcmRlcgAAAAAAAAwAAABPV29yc3QgZmlsbCBwcmljZSBhY2NlcHRlZDogYSBsb25nIGZpbGxzIGF0IG9yIGJlbG93IGl0LCBhIHNob3J0IGF0IG9yIGFib3ZlIGl0LgAAAAAQYWNjZXB0YWJsZV9wcmljZQAAAAsAAAAnQ29sbGF0ZXJhbCBwb3N0ZWQsIGJlZm9yZSB0aGUgb3BlbiBmZWUuAAAAAApjb2xsYXRlcmFsAAAAAAALAAAAAAAAAApjcmVhdGVkX2F0AAAAAAAGAAAAAAAAAAhleGVjX2ZlZQAAAAsAAAAAAAAAAmlkAAAAAAAGAAAAAAAAAAdpc19sb25nAAAAAAEAAAAAAAAABm1hcmtldAAAAAAAEQAAABFOb3Rpb25hbCBpbiBVU0RDLgAAAAAAAARzaXplAAAACwAAAAAAAAACc2wAAAAAAAsAAAAwVGFrZS1wcm9maXQgYW5kIHN0b3AtbG9zcyBwcmljZXM7IDAgbWVhbnMgdW5zZXQuAAAAAnRwAAAAAAALAAAAAAAAAAZ0cmFkZXIAAAAAABMAAABNRXhlY3V0aW9uIGZlZSBlc2Nyb3dlZCBmb3IgYSBmdXR1cmUgVFAvU0wgdHJpZ2dlciAoMCB3aGVuIG5vIHRyaWdnZXIgaXMgc2V0KS4AAAAAAAALdHJpZ2dlcl9mZWUAAAAACw==", "AAAAAQAAAAAAAAAAAAAABkNvbmZpZwAAAAAACAAAABdPcmJpdEZYIG9yYWNsZSBhZGFwdGVyLgAAAAAHYWRhcHRlcgAAAAATAAAAAAAAAAVhZG1pbgAAAAAAABMAAABNRml4ZWQgZmVlIHBhaWQgYnkgdGhlIHRyYWRlciBhdCByZXF1ZXN0IHRpbWUgdG8gd2hvZXZlciBleGVjdXRlcyB0aGUgcmVxdWVzdC4AAAAAAAAIZXhlY19mZWUAAAALAAAALFJlY2VpdmVzIHRoZSBwcm90b2NvbCBzaGFyZSBvZiB0cmFkaW5nIGZlZXMuAAAADWZlZV9yZWNpcGllbnQAAAAAAAATAAAAO1NlY29uZHMgYWZ0ZXIgd2hpY2ggYW4gdW5leGVjdXRlZCByZXF1ZXN0IG1heSBiZSBjYW5jZWxsZWQuAAAAAAxvcmRlcl9leHBpcnkAAAAGAAAASFNoYXJlIG9mIG9wZW4vY2xvc2UgZmVlcyB0aGF0IGdvZXMgdG8gdGhlIHByb3RvY29sIGluc3RlYWQgb2YgdGhlIHZhdWx0LgAAABBwcm90b2NvbF9mZWVfYnBzAAAABAAAAEhTRVAtNDEgdG9rZW4gdXNlZCBmb3IgbWFyZ2luLCBQbkwgYW5kIHZhdWx0IGRlcG9zaXRzIChVU0RDLCA3IGRlY2ltYWxzKS4AAAAEdXNkYwAAABMAAAAyU2Vjb25kcyBiZXR3ZWVuIGByZXF1ZXN0X3dpdGhkcmF3YCBhbmQgYHdpdGhkcmF3YC4AAAAAABF3aXRoZHJhd19jb29sZG93bgAAAAAAAAY=", "AAAAAQAAAJ5FdmVyeSBVU0RDIHVuaXQgaGVsZCBieSB0aGUgY29udHJhY3QgYmVsb25ncyB0byBleGFjdGx5IG9uZSBvZiB0aGVzZSBidWNrZXRzOgpgdG9rZW4uYmFsYW5jZShjb250cmFjdCkgPT0gdmF1bHRfYXNzZXRzICsgY29sbGF0ZXJhbCArIGVzY3JvdyArIHByb3RvY29sX2ZlZXNgLgAAAAAAAAAAAAhCYWxhbmNlcwAAAAYAAAAeTWFyZ2luIGJhY2tpbmcgb3BlbiBwb3NpdGlvbnMuAAAAAAAKY29sbGF0ZXJhbAAAAAAACwAAAEpDb2xsYXRlcmFsIGFuZCBleGVjdXRpb24gZmVlcyBvZiByZXF1ZXN0cyB0aGF0IGhhdmUgbm90IGJlZW4gZXhlY3V0ZWQgeWV0LgAAAAAABmVzY3JvdwAAAAAACwAAADNQcm90b2NvbCBmZWVzIG5vdCB5ZXQgY2xhaW1lZCBieSB0aGUgZmVlIHJlY2lwaWVudC4AAAAADXByb3RvY29sX2ZlZXMAAAAAAAALAAAAU1N1bSBvZiB0aGUgbWF4aW11bSBwYXlvdXRzIG9mIGFsbCBvcGVuIHBvc2l0aW9uczsgdmF1bHQgYXNzZXRzIG5ldmVyIGRyb3AgYmVsb3cgaXQuAAAAAAhyZXNlcnZlZAAAAAsAAAA+TFAgc2hhcmVzIG91dHN0YW5kaW5nLCBpbmNsdWRpbmcgc2hhcmVzIHF1ZXVlZCBmb3Igd2l0aGRyYXdhbC4AAAAAAAx0b3RhbF9zaGFyZXMAAAALAAAAQVVTREMgb3duZWQgYnkgbGlxdWlkaXR5IHByb3ZpZGVycyAoYmVmb3JlIHVucmVhbGlzZWQgdHJhZGVyIFBuTCkuAAAAAAAADHZhdWx0X2Fzc2V0cwAAAAs=", "AAAAAQAAAAAAAAAAAAAACFBvc2l0aW9uAAAAEwAAAAAAAAAMYm9ycm93X2luZGV4AAAACwAAAAAAAAAQY2xvc2VfYWNjZXB0YWJsZQAAAAsAAABVUGVuZGluZyBjbG9zZSByZXF1ZXN0OiB0aW1lIHJlcXVlc3RlZCAoMCA9IG5vbmUpLCB3b3JzdCBhY2NlcHRlZCBwcmljZSwgZXNjcm93ZWQgZmVlLgAAAAAAAAhjbG9zZV9hdAAAAAYAAAAAAAAADmNsb3NlX2V4ZWNfZmVlAAAAAAALAAAAHkNvbGxhdGVyYWwgYWZ0ZXIgdGhlIG9wZW4gZmVlLgAAAAAACmNvbGxhdGVyYWwAAAAAAAsAAAAAAAAAC2VudHJ5X3ByaWNlAAAAAAsAAAAAAAAADWZ1bmRpbmdfaW5kZXgAAAAAAAALAAAAAAAAAAJpZAAAAAAABgAAAAAAAAAHaXNfbG9uZwAAAAABAAAAAAAAAAZtYXJrZXQAAAAAABEAAABCUHJvZml0IGNhcCBvZiB0aGlzIHBvc2l0aW9uIChjb2xsYXRlcmFsICogbWF4X3Byb2ZpdF9icHMgYXQgb3BlbikuAAAAAAAKbWF4X3Byb2ZpdAAAAAAACwAAAAAAAAAJb3BlbmVkX2F0AAAAAAAABgAAAAAAAAAEc2l6ZQAAAAsAAAAAAAAAAnNsAAAAAAALAAAAAAAAAAJ0cAAAAAAACwAAAAAAAAAGdHJhZGVyAAAAAAATAAAAXUVzY3Jvd2VkIGZlZSBmb3Igd2hvZXZlciBleGVjdXRlcyB0aGUgVFAvU0wgdHJpZ2dlcjsgcmVmdW5kZWQgaWYgdGhlIHBvc2l0aW9uIGVuZHMgb3RoZXJ3aXNlLgAAAAAAAAt0cmlnZ2VyX2ZlZQAAAAALAAAATlRQL1NMIG9ubHkgdHJpZ2dlciBvbiBvcmFjbGUgcm91bmRzIHB1Ymxpc2hlZCBhZnRlciB0aGlzIHRpbWUgKG5vIGxvb2stYWhlYWQpLgAAAAAADnRyaWdnZXJfc2V0X2F0AAAAAAAGAAAAbnNpemUgKiBQUklDRV9TQ0FMRSAvIGVudHJ5X3ByaWNlLCByb3VuZGVkIGRvd247IHRoaXMgZXhhY3QgdmFsdWUgaXMgYWRkZWQgdG8gYW5kIHJlbW92ZWQKZnJvbSB0aGUgbWFya2V0IHNpZGUuAAAAAAAFdW5pdHMAAAAAAAAL", "AAAAAQAAAAAAAAAAAAAAC01hcmtldFN0YXRlAAAAAAYAAAAzQ3VtdWxhdGl2ZSBib3Jyb3cgZmVlIHBlciB1bml0IG9mIHNpemUsIFJBVEVfU0NBTEUuAAAAAAxib3Jyb3dfaW5kZXgAAAALAAAAWUN1bXVsYXRpdmUgZnVuZGluZyBwZXIgdW5pdCBvZiBzaXplIHBhaWQgYnkgbG9uZ3MgKG5lZ2F0aXZlOiBwYWlkIGJ5IHNob3J0cyksIFJBVEVfU0NBTEUuAAAAAAAADWZ1bmRpbmdfaW5kZXgAAAAAAAALAAAAAAAAAAxsYXN0X2FjY3J1YWwAAAAGAAAAkUxhc3QgcHJpY2UgdXNlZCBieSBhIGZpbGwsIGNsb3NlIG9yIGxpcXVpZGF0aW9uLiBWYWx1ZXMgb3BlbiBwb3NpdGlvbnMgd2hpbGUgdGhlIG1hcmtldCBpcwpjbG9zZWQgKHdlZWtlbmQpLCB3aGVuIHRoZSBvcmFjbGUgcHJpY2UgZG9lcyBub3QgbW92ZS4AAAAAAAAKbGFzdF9wcmljZQAAAAAACwAAAAAAAAAEbG9uZwAAB9AAAAAEU2lkZQAAAAAAAAAFc2hvcnQAAAAAAAfQAAAABFNpZGU=", "AAAAAQAAAAAAAAAAAAAAEVBlbmRpbmdXaXRoZHJhd2FsAAAAAAAAAgAAAAAAAAAGc2hhcmVzAAAAAAALAAAAAAAAAAl1bmxvY2tfYXQAAAAAAAAG", "AAAAAgAAAAAAAAAAAAAAC0Nsb3NlUmVzdWx0AAAAAAIAAAABAAAAGFVTREMgcGFpZCB0byB0aGUgdHJhZGVyLgAAAAZDbG9zZWQAAAAAAAEAAAALAAAAAQAAAC9DbG9zZSByZXF1ZXN0IGRyb3BwZWQ7IHRoZSBwb3NpdGlvbiBzdGF5cyBvcGVuLgAAAAAJQ2FuY2VsbGVkAAAAAAAAAQAAAAQ="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; usdc: string | Address; adapter: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    order : this.txFromJson<Result<Order, Error>>,  vault : this.txFromJson<Result<VaultInfo, Error>>,  config : this.txFromJson<Config>,  health : this.txFromJson<Result<Health, Error>>,  market : this.txFromJson<Result<MarketConfig, Error>>,  shares : this.txFromJson<bigint>,  deposit : this.txFromJson<Result<bigint, Error>>,  markets : this.txFromJson<Array<string>>,  balances : this.txFromJson<Balances>,  position : this.txFromJson<Result<Position, Error>>,  withdraw : this.txFromJson<Result<bigint, Error>>,  is_paused : this.txFromJson<boolean>,  liquidate : this.txFromJson<Result<bigint, Error>>,  set_admin : this.txFromJson<void>,  set_market : this.txFromJson<Result<null, Error>>,  set_params : this.txFromJson<Result<null, Error>>,  set_paused : this.txFromJson<void>,  cancel_close : this.txFromJson<Result<null, Error>>,  cancel_order : this.txFromJson<Result<null, Error>>,  execute_open : this.txFromJson<Result<OpenResult, Error>>,  market_state : this.txFromJson<Result<MarketState, Error>>,  request_open : this.txFromJson<Result<bigint, Error>>,  set_triggers : this.txFromJson<Result<null, Error>>,  execute_close : this.txFromJson<Result<CloseResult, Error>>,  position_fees : this.txFromJson<Result<PositionFees, Error>>,  request_close : this.txFromJson<Result<null, Error>>,  cancel_withdraw : this.txFromJson<Result<bigint, Error>>,  execute_trigger : this.txFromJson<Result<bigint, Error>>,  request_withdraw : this.txFromJson<Result<bigint, Error>>,  set_fee_recipient : this.txFromJson<void>,  pending_withdrawal : this.txFromJson<Array<PendingWithdrawal>>,  claim_protocol_fees : this.txFromJson<Result<bigint, Error>>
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
   * Build a topics filter row for the "Deposit" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  depositEventFilter(topicValues?: { owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Deposit", topicValues);
  }
  /**
   * Build a topics filter row for the "Withdraw" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawEventFilter(topicValues?: { owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Withdraw", topicValues);
  }
  /**
   * Build a topics filter row for the "ConfigSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  configSetEventFilter(): string[] {
    return this.spec.eventTopicFilter("ConfigSet");
  }
  /**
   * Build a topics filter row for the "MarketSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  marketSetEventFilter(topicValues?: { market?: string }): string[] {
    return this.spec.eventTopicFilter("MarketSet", topicValues);
  }
  /**
   * Build a topics filter row for the "PausedSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  pausedSetEventFilter(): string[] {
    return this.spec.eventTopicFilter("PausedSet");
  }
  /**
   * Build a topics filter row for the "Liquidated" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  liquidatedEventFilter(topicValues?: { liquidator?: string | Address }): string[] {
    return this.spec.eventTopicFilter("Liquidated", topicValues);
  }
  /**
   * Build a topics filter row for the "FeesClaimed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  feesClaimedEventFilter(topicValues?: { recipient?: string | Address }): string[] {
    return this.spec.eventTopicFilter("FeesClaimed", topicValues);
  }
  /**
   * Build a topics filter row for the "TriggersSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  triggersSetEventFilter(topicValues?: { trader?: string | Address }): string[] {
    return this.spec.eventTopicFilter("TriggersSet", topicValues);
  }
  /**
   * Build a topics filter row for the "OrderCreated" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  orderCreatedEventFilter(topicValues?: { trader?: string | Address; market?: string }): string[] {
    return this.spec.eventTopicFilter("OrderCreated", topicValues);
  }
  /**
   * Build a topics filter row for the "CloseCancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  closeCancelledEventFilter(topicValues?: { trader?: string | Address }): string[] {
    return this.spec.eventTopicFilter("CloseCancelled", topicValues);
  }
  /**
   * Build a topics filter row for the "CloseRequested" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  closeRequestedEventFilter(topicValues?: { trader?: string | Address }): string[] {
    return this.spec.eventTopicFilter("CloseRequested", topicValues);
  }
  /**
   * Build a topics filter row for the "OrderCancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  orderCancelledEventFilter(topicValues?: { trader?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OrderCancelled", topicValues);
  }
  /**
   * Build a topics filter row for the "PositionClosed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  positionClosedEventFilter(topicValues?: { trader?: string | Address; market?: string }): string[] {
    return this.spec.eventTopicFilter("PositionClosed", topicValues);
  }
  /**
   * Build a topics filter row for the "PositionOpened" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  positionOpenedEventFilter(topicValues?: { trader?: string | Address; market?: string }): string[] {
    return this.spec.eventTopicFilter("PositionOpened", topicValues);
  }
  /**
   * Build a topics filter row for the "WithdrawCancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawCancelledEventFilter(topicValues?: { owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("WithdrawCancelled", topicValues);
  }
  /**
   * Build a topics filter row for the "WithdrawRequested" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  withdrawRequestedEventFilter(topicValues?: { owner?: string | Address }): string[] {
    return this.spec.eventTopicFilter("WithdrawRequested", topicValues);
  }
}