/** `pnpm start`: both testnet relayers in one process. They sign with different accounts. */
import { startRelayer } from "./relayer/run.js";
import { logger } from "./lib/log.js";
import { watchdog } from "./lib/watchdog.js";
import { startRemote } from "./remote/run.js";

const log = logger("relayers");
const prices = startRelayer(log.child("prices"));
const remote = startRemote(log.child("base-route"));

// Five minutes without progress. Exiting is safe: the next start finds every open order again.
const check = watchdog({ prices: () => prices.steps, ...(remote && { "base-route": () => remote.steps }) }, (name) => {
  log.error("stuck, restarting", { name });
  process.exit(1);
});
setInterval(check, 30_000);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    prices.stop();
    remote?.stop();
    process.exit(0);
  });
}
