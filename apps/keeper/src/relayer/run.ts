/**
 * Testnet price relayer. Reads live Reflector MAINNET prices (read-only simulation, nothing is ever
 * sent to mainnet) and writes them to the OrbitFX testnet oracle with the same round timestamp, so
 * testnet trading uses real market prices. Polls every `POLL_SECONDS`; writes once per new round.
 */
import { deviationBps, oracleClient, TxSender, view } from "@orbitfx/sdk";
import { config, testnetServer } from "../lib/env.js";
import { loadKeypair } from "../lib/keys.js";
import type { Logger } from "../lib/log.js";
import { retry } from "../lib/retry.js";
import { CHECK_FEEDS, PRIMARY_FEEDS, readFeeds, testnetAsset } from "./feeds.js";
import { planRound, type Plan, type Reading } from "./plan.js";

const POLL_SECONDS = Number(process.env.RELAYER_POLL_SECONDS ?? 15);
/** Testnet adapter max age is 900s; write a carried round well before that. */
const HEARTBEAT_SECONDS = 600;

export interface Relayer {
  tick(): Promise<Plan | null>;
  stop(): void;
}

export function startRelayer(log: Logger, { loop = true } = {}): Relayer {
  const sender = new TxSender({ server: testnetServer(), passphrase: config.testnet.passphrase, keypair: loadKeypair(config.identities.relayer, "RELAYER_SECRET") });
  const oracle = oracleClient(config.testnet, config.contracts.testOracle, sender.clientOptions());
  const markets = PRIMARY_FEEDS.map((f) => f.market);
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const testnetLast = async () => {
    const entries = await Promise.all(
      markets.map(async (m) => {
        const pd = await retry(() => view("lastprice", () => oracle.lastprice({ asset: testnetAsset(m) })));
        return [m, pd] as const;
      }),
    );
    return new Map(entries);
  };

  async function tick(): Promise<Plan | null> {
    const { readings, failed } = await readFeeds(config.mainnet, PRIMARY_FEEDS);
    if (failed.length) log.warn("mainnet feeds unavailable, carrying last price", { failed });
    const before = await testnetLast();
    const plan = planRound({
      mainnet: withFallback(readings, failed, before),
      testnetLast: new Map([...before].flatMap(([m, pd]) => (pd ? [[m, Number(pd.timestamp)] as const] : []))),
      now: Math.floor(Date.now() / 1000),
      heartbeatAfter: HEARTBEAT_SECONDS,
    });
    if (!plan) return null;

    const res = await sender.send("set_prices", () =>
      oracle.set_prices({ updates: plan.updates.map((u) => [testnetAsset(u.market), u.price]), timestamp: BigInt(plan.timestamp) }),
    );
    const after = await testnetLast();
    const comparison = plan.updates.map((u) => {
      const written = after.get(u.market);
      const source = readings.find((r) => r.market === u.market);
      return {
        market: u.market,
        mainnet: source?.price,
        mainnetTs: source?.timestamp,
        testnet: written?.price,
        testnetTs: written ? Number(written.timestamp) : undefined,
        match: written?.price === source?.price && Number(written?.timestamp) === plan.timestamp,
        carried: u.carried,
      };
    });
    log.info("round relayed", {
      round: plan.timestamp,
      lagSeconds: Math.floor(Date.now() / 1000) - plan.timestamp,
      tx: res.hash,
      allMatch: comparison.every((c) => c.match || c.carried),
      markets: comparison,
    });
    await logCheckFeeds(readings);
    return plan;
  }

  async function logCheckFeeds(primary: Reading[]) {
    const { readings } = await readFeeds(config.mainnet, CHECK_FEEDS);
    const deviations = readings.flatMap((c) => {
      const p = primary.find((r) => r.market === c.market);
      return p ? [{ market: c.market, deviationBps: Number(deviationBps(p.price, c.price)) }] : [];
    });
    if (deviations.length) log.info("check feeds (informational; testnet adapter has none configured)", { deviations });
  }

  const loopOnce = async () => {
    try {
      await tick();
    } catch (e) {
      log.error("relay failed, will retry", { err: e });
    }
    if (!stopped && loop) timer = setTimeout(loopOnce, POLL_SECONDS * 1000);
  };
  if (loop) void loopOnce();
  log.info("relayer started", { account: sender.publicKey, oracle: config.contracts.testOracle, markets, pollSeconds: POLL_SECONDS });

  return {
    tick,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** A failed mainnet read keeps the market fresh at its last testnet price (carried forward). */
function withFallback(readings: Reading[], failed: string[], last: Map<string, { price: bigint; timestamp: bigint } | null>): Reading[] {
  const carried = failed.flatMap((m) => {
    const pd = last.get(m);
    return pd ? [{ market: m, price: pd.price, timestamp: Number(pd.timestamp) }] : [];
  });
  return [...readings, ...carried];
}
