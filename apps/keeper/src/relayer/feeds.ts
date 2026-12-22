/** Reflector mainnet feeds (read-only) and the testnet oracle keys they are copied to. */
import { MARKETS, type OracleSource, Oracle, REFLECTOR_MAINNET, oracleClient, view, type Network } from "@orbitfx/sdk";
import { retry } from "../lib/retry.js";
import type { Reading } from "./plan.js";

export interface Feed {
  market: string;
  oracle: string;
  asset: Oracle.Asset;
}

export function feedOf(source: OracleSource): { oracle: string; asset: Oracle.Asset } {
  switch (source.feed) {
    case "reflector-fx":
      return { oracle: REFLECTOR_MAINNET.fx, asset: { tag: "Other", values: [source.symbol] } };
    case "reflector-cex":
      return { oracle: REFLECTOR_MAINNET.cex, asset: { tag: "Other", values: [source.symbol] } };
    case "reflector-dex":
      return { oracle: REFLECTOR_MAINNET.dex, asset: { tag: "Stellar", values: [source.contract] } };
  }
}

/** Primary feed of every market. Relayed to the testnet oracle under `Other(<market id>)`. */
export const PRIMARY_FEEDS: Feed[] = MARKETS.map((m) => ({ market: m.id, ...feedOf(m.primary) }));

/**
 * Second (check) feeds. The testnet adapter is deployed without check feeds (deploy-testnet.sh
 * passes `--check '[]'`), so these are only read to log how far they are from the primary.
 */
export const CHECK_FEEDS: Feed[] = MARKETS.flatMap((m) => (m.check ? [{ market: m.id, ...feedOf(m.check) }] : []));

/** Testnet oracle key for a market. */
export const testnetAsset = (market: string): Oracle.Asset => ({ tag: "Other", values: [market] });

/** Latest price of each feed; feeds that fail after retries are left out (and reported). */
export async function readFeeds(net: Network, feeds: Feed[]): Promise<{ readings: Reading[]; failed: string[] }> {
  const results = await Promise.allSettled(
    feeds.map(async (f) => {
      const pd = await retry(() => view("lastprice", () => oracleClient(net, f.oracle).lastprice({ asset: f.asset })));
      if (!pd) throw new Error(`no price for ${f.market}`);
      return { market: f.market, price: pd.price, timestamp: Number(pd.timestamp) };
    }),
  );
  const readings: Reading[] = [];
  const failed: string[] = [];
  results.forEach((r, i) => (r.status === "fulfilled" ? readings.push(r.value) : failed.push(feeds[i]!.market)));
  return { readings, failed };
}
