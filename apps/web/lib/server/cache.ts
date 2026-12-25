import { unstable_cache } from "next/cache";

const inflight = new Map<string, Promise<unknown>>();

/**
 * Kept in Next's data cache, which survives restarts and is shared between servers. An old answer is served
 * while a new one is fetched, and stays if the fetch fails, so a chart that loaded once keeps loading.
 */
export function shared<T>(key: string[], seconds: number, read: () => Promise<T>): Promise<T> {
  const id = key.join(" ");
  let running = inflight.get(id) as Promise<T> | undefined;
  if (!running) {
    running = unstable_cache(read, key, { revalidate: seconds })().finally(() => inflight.delete(id));
    inflight.set(id, running);
  }
  return running;
}
