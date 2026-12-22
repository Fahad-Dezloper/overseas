/** `pnpm bots`: labelled testnet bot traders + bot LP (needs the relayer and keeper running). */
import { logger } from "../lib/log.js";
import { startBots } from "./run.js";

const log = logger("bots");
const bots = await startBots(log);
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    bots.stop();
    log.info("bots stopped");
    process.exit(0);
  });
}
