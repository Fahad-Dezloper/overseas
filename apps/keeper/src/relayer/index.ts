/** `pnpm relayer`: run only the testnet price relayer. */
import { logger } from "../lib/log.js";
import { startRelayer } from "./run.js";

const relayer = startRelayer(logger("relayer"));
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (relayer.stop(), process.exit(0)));
