/**
 * Contract error codes. Each contract has its own range, so a code names its source even when it comes
 * back through another contract. Test-oracle errors (1-2) only occur when calling the oracle directly.
 */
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

/** `RouterError` in swap-router/src/lib.rs. */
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
  RouterBelowMinimum: 906,
  RouterBelowOracle: 907,
  RouterOracleUnavailable: 908,
} as const;

/** Cross-chain gateway. */
export const GATEWAY_ERRORS: Record<number, string> = {
  950: "BuysPaused",
  951: "Expired",
  952: "BadAmount",
  953: "AssetNotListed",
  954: "PoolNotListed",
  955: "AboveLimit",
  956: "BadConfig",
  957: "UnsupportedAddress",
  958: "MinimumMissing",
  959: "RelayFeeTooHigh",
};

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
  return ADAPTER_ERRORS[code] ?? ROUTER_ERRORS[code] ?? GATEWAY_ERRORS[code] ?? `Error${code}`;
}

const CONTRACT_ERROR = /Error\(Contract, #(\d+)\)/;

/** Contract error code embedded in an RPC / SDK error message, if any. */
export function contractErrorCode(err: unknown): number | undefined {
  const text = err instanceof Error ? err.message : String(err);
  const m = CONTRACT_ERROR.exec(text);
  return m?.[1] ? Number(m[1]) : undefined;
}
