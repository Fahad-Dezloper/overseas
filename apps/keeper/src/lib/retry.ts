import { sleep } from "@overseas/sdk";

/** Run `fn`, retrying failures with exponential backoff (`baseMs`, 2x, 4x …). */
export async function retry<T>(fn: () => Promise<T>, { attempts = 4, baseMs = 1000 } = {}): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts) throw e;
      await sleep(baseMs * 2 ** (i - 1));
    }
  }
}
