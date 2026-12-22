// Phase 2.3: event indexer + REST/WebSocket API (markets, prices, candles, positions, vault stats).
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { MARKETS } from "@orbitfx/sdk";

const app = new Hono();
app.get("/health", (c) => c.json({ ok: true }));
app.get("/markets", (c) => c.json(MARKETS));
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 4000) });
