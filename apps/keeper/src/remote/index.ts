/** `pnpm --filter @overseas/keeper remote` */
import { logger } from "../lib/log.js";
import { startRemote } from "./run.js";

const relay = startRemote(logger("base-route"));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => relay?.stop());
