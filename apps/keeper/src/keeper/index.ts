/** `pnpm keeper`: run only the keeper (orders, closes, liquidations, TP/SL). */
import { logger } from "../lib/log.js";
import { startKeeper } from "./run.js";

const keeper = await startKeeper(logger("keeper"));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (keeper.stop(), process.exit(0)));
