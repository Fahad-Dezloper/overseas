/**
 * Pure relay planning: which prices to write to the testnet oracle, at which round timestamp.
 *
 * The test oracle takes one timestamp per `set_prices` call and requires it to strictly increase
 * per asset. Every market is written at the newest Reflector round seen. A market whose own feed
 * has not advanced to that round is carried forward at its latest price (flagged `carried`), so no
 * market goes stale: a stale market with open positions blocks vault deposits and withdrawals.
 */
import { ORACLE_RESOLUTION } from "@orbitfx/sdk";

export interface Reading {
  market: string;
  price: bigint;
  /** Reflector round timestamp (seconds, aligned to 300s). */
  timestamp: number;
}

export interface Update {
  market: string;
  price: bigint;
  /** The market's own feed is older than the round being written. */
  carried: boolean;
  sourceTimestamp: number;
}

export interface Plan {
  timestamp: number;
  updates: Update[];
}

export interface PlanInput {
  /** Latest mainnet reading per market. */
  mainnet: Reading[];
  /** Last round written to the testnet oracle per market (absent = never written). */
  testnetLast: Map<string, number>;
  /** Current time (seconds). */
  now: number;
  /**
   * If nothing new arrived for this long since the last write, write a carried-forward round at the
   * current aligned time so markets stay inside the adapter's max age (900s on testnet).
   */
  heartbeatAfter: number;
}

export function planRound({ mainnet, testnetLast, now, heartbeatAfter }: PlanInput): Plan | null {
  if (mainnet.length === 0) return null;
  const newestSource = Math.max(...mainnet.map((r) => r.timestamp));
  const lastWritten = Math.max(0, ...testnetLast.values());
  let timestamp = newestSource;
  if (timestamp <= lastWritten && now - lastWritten >= heartbeatAfter) {
    timestamp = Math.floor(now / ORACLE_RESOLUTION) * ORACLE_RESOLUTION;
  }
  const updates = mainnet
    .filter((r) => (testnetLast.get(r.market) ?? 0) < timestamp)
    .map((r) => ({ market: r.market, price: r.price, carried: r.timestamp < timestamp, sourceTimestamp: r.timestamp }));
  return updates.length > 0 ? { timestamp, updates } : null;
}
