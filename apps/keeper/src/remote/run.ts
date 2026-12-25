/** Starts the Stellar to Base relayer on the test networks, if a Base Sepolia key is configured. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { REMOTE } from "@overseas/sdk";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadKeypair } from "../lib/keys.js";
import type { Logger } from "../lib/log.js";
import { Relay } from "./relay.js";
import { Store } from "./store.js";

const root = fileURLToPath(new URL("../../../../", import.meta.url));

export function startRemote(log: Logger): Relay | null {
  if (existsSync(`${root}.env.testnet`)) process.loadEnvFile(`${root}.env.testnet`);
  const key = process.env.BASE_SEPOLIA_KEY;
  if (!key) {
    log.warn("not started: BASE_SEPOLIA_KEY is not set, so orders on Base will wait (see .env.example)");
    return null;
  }
  const relay = new Relay({
    net: REMOTE.testnet,
    account: privateKeyToAccount(key as Hex),
    stellar: loadKeypair("orbitfx-keeper", "REMOTE_STELLAR_SECRET"),
    store: new Store(`${process.env.RELAYER_DATA_DIR ?? `${root}apps/keeper/data`}/remote-testnet.json`),
    log,
    subsidise: true,
  });
  void relay.run();
  log.info("started", { router: REMOTE.testnet.base.router });
  return relay;
}
