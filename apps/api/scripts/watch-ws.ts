/**
 * Prints live WebSocket pushes from the running API (`price` on every new oracle round, `trade` on
 * every open/close) for a while, then exits non-zero if nothing arrived.
 * Usage: pnpm --filter @orbitfx/api watch:ws [seconds=360]
 */
import { config } from "../src/config.js";

const seconds = Number(process.argv[2] ?? 360);
const url = process.env.API_WS_URL ?? `ws://localhost:${config.port}/ws`;
const counts: Record<string, number> = {};
const ws = new WebSocket(url);
ws.onopen = () => console.log(`connected to ${url}, listening for ${seconds}s`);
ws.onmessage = (m) => {
  const msg = JSON.parse(String(m.data)) as { type: string };
  counts[msg.type] = (counts[msg.type] ?? 0) + 1;
  console.log(JSON.stringify(msg));
};
ws.onerror = () => {
  console.error(`could not connect to ${url}: is the API running?`);
  process.exit(1);
};
setTimeout(() => {
  console.log(`received: ${JSON.stringify(counts)}`);
  ws.close();
  process.exit(Object.keys(counts).length ? 0 : 1);
}, seconds * 1000);
