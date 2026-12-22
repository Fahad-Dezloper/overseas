/**
 * `pnpm dev` / `pnpm start`: the testnet price relayer and the keeper in one process. They sign
 * with different accounts (orbitfx-admin owns the test oracle; orbitfx-keeper + channels execute),
 * so their transaction sequences never collide.
 */
import { logger } from "./lib/log.js";
import { startKeeper } from "./keeper/run.js";
import { startRelayer } from "./relayer/run.js";

const log = logger("keeper-app");
const relayer = startRelayer(log.child("relayer"));
const keeper = await startKeeper(log.child("keeper"));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    relayer.stop();
    keeper.stop();
    log.info("stopped", { ...keeper.stats });
    process.exit(0);
  });
}
