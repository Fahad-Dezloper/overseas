/** Usage: pnpm --filter @overseas/keeper circle:usdc <identity> <usdc> */
import { loadKeypair } from "../src/lib/keys.js";
import { buyUsdc } from "../src/lib/usdc.js";

const [identity, amount] = process.argv.slice(2);
if (!identity || !(Number(amount) > 0)) throw new Error("Usage: circle:usdc <identity> <usdc>");
const keys = loadKeypair(identity);
const { hash, xlm } = await buyUsdc(keys, keys.publicKey(), Number(amount));
console.log(`${identity} received ${amount} USDC for about ${xlm.toFixed(2)} XLM: ${hash}`);
