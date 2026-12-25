/** Live gold price from Binance's public market data, read by the browser. No key, and no account data. */
import { getJson } from "./horizon";

const REST = "https://data-api.binance.vision/api/v3/ticker/bookTicker";
const STREAM = "wss://data-stream.binance.vision/ws";
const RECONNECT_MS = 3_000;

const middle = (bid: string, ask: string): number | null => {
  const p = (Number(bid) + Number(ask)) / 2;
  return Number.isFinite(p) && p > 0 ? p : null;
};

export async function fetchTick(symbol: string): Promise<number | null> {
  const t = await getJson<{ bidPrice: string; askPrice: string }>(`${REST}?symbol=${symbol}`, "Binance");
  return middle(t.bidPrice, t.askPrice);
}

/** Middle of the best buy and sell price on every change. Reconnects until it is closed. */
export function streamTick(symbol: string, onPrice: (p: number) => void): () => void {
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let open = true;
  const connect = () => {
    socket = new WebSocket(`${STREAM}/${symbol.toLowerCase()}@bookTicker`);
    socket.onmessage = (e: MessageEvent<string>) => {
      const t = JSON.parse(e.data) as { b: string; a: string };
      const p = middle(t.b, t.a);
      if (p !== null) onPrice(p);
    };
    socket.onclose = () => {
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
