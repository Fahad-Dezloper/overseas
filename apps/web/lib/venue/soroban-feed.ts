/**
 * WebSocket feed from apps/api: oracle rounds and fills. Reconnects with backoff and tells the
 * user when the socket drops, so "nothing is happening" is never confused with "the feed died".
 */
import { revalidate } from "@/hooks/useQuery";
import type { WsMessage } from "../api/types";
import { BOT_ACCOUNTS, DATA_SOURCE, explorer, WS_URL } from "../config";
import { rawToUsd, usdc } from "../format";
import { feedStatus, pushFill, setTick } from "../live";
import { toast } from "../toast";
import type { CloseKind } from "./types";

let started = false;
let wasOpen = false;
let attempts = 0;

export function startSorobanFeed(): void {
  if (started || DATA_SOURCE === "mock" || typeof window === "undefined") return;
  started = true;
  connect();
}

function connect() {
  feedStatus.set("connecting");
  let socket: WebSocket;
  try {
    socket = new WebSocket(WS_URL);
  } catch {
    retry();
    return;
  }
  socket.onopen = () => {
    if (wasOpen) toast({ kind: "success", title: "Live feed reconnected", ttl: 3000 });
    wasOpen = true;
    attempts = 0;
    feedStatus.set("open");
    revalidate("");
  };
  socket.onmessage = (ev) => {
    let msg: WsMessage;
    try {
      msg = JSON.parse(String(ev.data)) as WsMessage;
    } catch {
      return;
    }
    if (msg.type === "price") {
      setTick(msg.market, { ts: msg.ts, price: rawToUsd(msg.price) });
      revalidate(`candles:${msg.market}`);
      revalidate(`rounds:${msg.market}`);
      revalidate("markets");
    } else if (msg.type === "trade") onTrade(msg);
  };
  socket.onclose = () => {
    if (feedStatus.get() === "open") toast({ kind: "error", title: "Live feed disconnected", body: "Reconnecting…", ttl: 4000 });
    feedStatus.set("closed");
    retry();
  };
  socket.onerror = () => socket.close();
}

function retry() {
  attempts++;
  setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5)));
}

const KINDS: CloseKind[] = ["close", "take_profit", "stop_loss", "liquidation"];

function onTrade(msg: Extract<WsMessage, { type: "trade" }>) {
  const d = msg.data;
  const opened = msg.event === "PositionOpened";
  const trader = String(d.trader ?? "");
  const market = String(d.market ?? "");
  pushFill({
    id: `${msg.tx}-${String(d.position_id)}-${opened ? "o" : "c"}`,
    ts: msg.ts,
    market,
    isLong: !!d.is_long,
    kind: opened ? "open" : (KINDS[Number(d.kind ?? 0)] ?? "close"),
    size: usdc(String(d.size ?? "0")),
    price: rawToUsd(String((opened ? d.entry_price : d.exit_price) ?? "0")),
    pnl: opened ? undefined : usdc(String(d.pnl ?? "0")),
    trader,
    isBot: BOT_ACCOUNTS.has(trader),
    txUrl: explorer.tx(msg.tx),
  });
  revalidate(`fills:`);
  revalidate("markets");
  revalidate(`positions:${trader}`);
  revalidate(`account:${trader}`);
}
