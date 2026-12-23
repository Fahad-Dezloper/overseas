/** `pnpm dev`: both testnet relayers in one process. They sign with different accounts. */
import { startRelayer } from "./relayer/run.js";
import { logger } from "./lib/log.js";
import { startRemote } from "./remote/run.js";

const log = logger("relayers");
const prices = startRelayer(log.child("prices"));
const remote = startRemote(log.child("base-route"));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    prices.stop();
    remote?.stop();
    process.exit(0);
  });
}
