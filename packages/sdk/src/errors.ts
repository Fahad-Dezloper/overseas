/**
 * Contract error codes. Exchange errors start at 100; oracle adapter errors (1-9) propagate through
 * the exchange unchanged when a price is unavailable (e.g. `NotYet` while the next round is pending).
 * Test-oracle errors (1-2) only occur when calling the oracle directly.
 */
import { Error as ExchangeErrorSpec } from "./generated/exchange/index.js";

export const ADAPTER_ERRORS: Record<number, string> = {
  1: "UnknownMarket",
  2: "NoPrice",
  3: "Stale",
  4: "Deviation",
  5: "MarketClosed",
  6: "BadConfig",
  7: "NotYet",
  8: "Overflow",
  9: "FutureTimestamp",
};

export const EXCHANGE_ERRORS: Record<number, string> = Object.fromEntries(
  Object.entries(ExchangeErrorSpec).map(([code, { message }]) => [Number(code), message]),
);

/** `RouterError` in swap-router/src/lib.rs. Prefixed because some names also exist on the exchange. */
export const ROUTER_ERRORS: Record<number, string> = {
  900: "RouterPaused",
  901: "RouterExpired",
  902: "RouterBadAmount",
  903: "RouterBadRoute",
  904: "RouterTokenNotListed",
  905: "RouterBadConfig",
  906: "RouterBelowMinimum",
  907: "RouterBelowOracle",
  908: "RouterOracleUnavailable",
  909: "RouterInputNotSpent",
  910: "RouterOverflow",
};

export const ORACLE_ERRORS: Record<number, string> = { 1: "NonPositivePrice", 2: "TimestampNotIncreasing" };

/** Error codes worth naming in callers. */
export const ErrorCode = {
  Stale: 3,
  MarketClosed: 5,
  NotYet: 7,
  InsufficientLiquidity: 106,
  OrderNotFound: 111,
  PositionNotFound: 112,
  OpenInterestCap: 115,
  NotLiquidatable: 120,
  NotTriggered: 121,
  RouterBelowMinimum: 906,
  RouterBelowOracle: 907,
  RouterOracleUnavailable: 908,
} as const;

/** A contract call that failed in simulation or on-chain with a known contract error code. */
export class ContractCallError extends Error {
  constructor(
    readonly code: number,
    readonly method: string,
    detail?: string,
  ) {
    super(`${method}: ${errorName(code)} (#${code})${detail ? `: ${detail}` : ""}`);
    this.name = "ContractCallError";
  }
}

export function errorName(code: number): string {
  return EXCHANGE_ERRORS[code] ?? ADAPTER_ERRORS[code] ?? ROUTER_ERRORS[code] ?? `Error${code}`;
}

const CONTRACT_ERROR = /Error\(Contract, #(\d+)\)/;

/** Contract error code embedded in an RPC / SDK error message, if any. */
export function contractErrorCode(err: unknown): number | undefined {
  const text = err instanceof Error ? err.message : String(err);
  const m = CONTRACT_ERROR.exec(text);
  return m?.[1] ? Number(m[1]) : undefined;
}

/** Code for an exchange `Err({ message })` result returned by a generated client. */
export function exchangeCodeByName(message: string): number | undefined {
  const hit = Object.entries(EXCHANGE_ERRORS).find(([, name]) => name === message);
  return hit ? Number(hit[0]) : undefined;
}
