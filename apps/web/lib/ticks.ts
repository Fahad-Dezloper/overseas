/** Live prices from Kraken's public market data, read by the browser. No key, and no account data. */
import { getJson } from "./horizon";

const REST = "https://api.kraken.com/0/public/Ticker";
const STREAM = "wss://ws.kraken.com/v2";
const RECONNECT_MS = 3_000;

const middle = (bid: number | string, ask: number | string): number | null => {
  const p = (Number(bid) + Number(ask)) / 2;
  return Number.isFinite(p) && p > 0 ? p : null;
};

export async function fetchTick(symbol: string): Promise<number | null> {
  const t = await getJson<{ result?: Record<string, { a: string[]; b: string[] }> }>(`${REST}?pair=${symbol.replace("/", "")}`, "Kraken");
  const first = Object.values(t.result ?? {})[0];
  return first ? middle(first.b[0]!, first.a[0]!) : null;
}

/** The price in a message of the stream, or null for the messages that carry none. */
export function tickPrice(message: { channel?: string; data?: { bid: number; ask: number }[] }): number | null {
  const t = message.channel === "ticker" ? message.data?.[0] : undefined;
  return t ? middle(t.bid, t.ask) : null;
}

/** Middle of the best buy and sell price on every change. Reconnects until it is closed. */
export function streamTick(symbol: string, onPrice: (p: number) => void): () => void {
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let open = true;
  const connect = () => {
    const s = (socket = new WebSocket(STREAM));
    s.onopen = () => s.send(JSON.stringify({ method: "subscribe", params: { channel: "ticker", symbol: [symbol], event_trigger: "bbo" } }));
    s.onmessage = (e: MessageEvent<string>) => {
      const p = tickPrice(JSON.parse(e.data));
      if (p !== null) onPrice(p);
    };
    s.onclose = () => {
      if (open) retry = setTimeout(connect, RECONNECT_MS);
    };
  };
  connect();
  return () => {
    open = false;
    clearTimeout(retry);
    socket?.close();
  };
}
