/** An upstream refusal the user should see as "no quote", with a plain reason. */
export class NoQuote extends Error {}

export async function getJson<T>(url: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<{ status: number; headers: Headers; body: T }> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...init.headers }, signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, headers: res.headers, body: (await res.json().catch(() => ({}))) as T };
}
