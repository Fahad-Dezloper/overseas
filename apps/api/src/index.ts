/** OrbitFX API: event indexer + REST + WebSocket (`/ws`: live oracle rounds and trades) + mainnet arb scan. */
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import type { WSContext } from "hono/ws";
import { ArbScanner } from "./arb.js";
import { config } from "./config.js";
import { Faucet } from "./faucet.js";
import { openDb } from "./db.js";
import { Indexer } from "./indexer.js";
import { toJson } from "./json.js";
import { routes } from "./routes.js";
import { createSwapService } from "./swap/index.js";

const db = openDb(config.dbPath);
const clients = new Set<WSContext>();
const broadcast = (msg: unknown) => {
  const text = JSON.stringify(toJson(msg));
  for (const ws of clients) ws.send(text);
};

const indexer = new Indexer(db, {
  onPrice: (p) => broadcast({ type: "price", ...p }),
  onEvent: (e) => {
    if (e.event.name === "PositionOpened" || e.event.name === "PositionClosed") broadcast({ type: "trade", event: e.event.name, ts: e.closedAt, tx: e.txHash, data: e.event.data });
  },
});

const arb = new ArbScanner(config.arbScanMs);
const faucet = Faucet.fromKeystore(config.faucet.identity, config.faucet.amount, config.faucet.cooldownMs);
const app = routes(db, indexer, arb, faucet, createSwapService());
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });
app.get(
  "/ws",
  upgradeWebSocket(() => ({
    onOpen: (_e, ws) => void clients.add(ws),
    onClose: (_e, ws) => void clients.delete(ws),
  })),
);

const server = serve({ fetch: app.fetch, port: config.port }, (info) => console.log(JSON.stringify({ t: new Date().toISOString(), svc: "api", msg: "listening", port: info.port, db: config.dbPath, faucet: faucet.enabled })));
injectWebSocket(server);
indexer.start();
arb.start();

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    indexer.stop();
    arb.stop();
    server.close();
    db.close();
    process.exit(0);
  });
}
