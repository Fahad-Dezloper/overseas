/**
 * LI.FI routes, prices only (no transaction is requested). Without a key LI.FI allows 75 requests per
 * two hours, so the client reads the rate-limit headers and stops before it is cut off.
 */
import { fromUnits, SWAP_USDC, toUnits, type RawQuote, type SwapToken } from "@orbitfx/sdk";
import { getJson, NoQuote } from "./http.js";

interface Route {
  toAmount: string;
  toAmountMin: string;
  gasCostUSD?: string;
  steps: { toolDetails: { name: string }; action: { fromChainId: number }; estimate: { executionDuration?: number } }[];
}

export class Lifi {
  private pausedUntil = 0;

  constructor(private readonly apiKey: string) {}

  async quote(from: SwapToken, to: SwapToken, amount: string): Promise<Omit<RawQuote, "token">> {
    if (Date.now() < this.pausedUntil) throw new NoQuote(`Rate limit reached, back in ${Math.ceil((this.pausedUntil - Date.now()) / 60_000)} min`);
    const { status, headers, body } = await getJson<{ routes?: Route[] }>("https://li.quest/v1/advanced/routes", {
      method: "POST",
      headers: this.apiKey ? { "x-lifi-api-key": this.apiKey } : {},
      body: JSON.stringify({
        fromChainId: from.lifi!.chainId,
        toChainId: to.lifi!.chainId,
        fromTokenAddress: from.lifi!.address,
        toTokenAddress: to.lifi!.address,
        fromAmount: toUnits(amount, from.decimals).toString(),
        options: { slippage: 0.01, order: "CHEAPEST" },
      }),
    });
    const remaining = headers.get("ratelimit-remaining");
    if (status === 429 || remaining === "0") this.pausedUntil = Date.now() + Number(headers.get("ratelimit-reset") ?? 60) * 1000;
    if (status === 429) throw new NoQuote("Rate limit reached");
    if (status !== 200) throw new NoQuote(`Unavailable (${status})`);
    const out = (r: Route) => BigInt(r.toAmount);
    const best = body.routes?.reduce<Route | undefined>((b, r) => (!b || out(r) > out(b) ? r : b), undefined);
    if (!best) throw new NoQuote("No route at this size");
    const eta = best.steps.reduce((s, x) => s + (x.estimate.executionDuration ?? 0), 0);
    return {
      venue: "lifi",
      via: best.steps.map((s) => s.toolDetails.name),
      amountOut: fromUnits(best.toAmount, to.decimals),
      minOut: fromUnits(best.toAmountMin, to.decimals),
      gasUsd: Number(best.gasCostUSD ?? 0),
      etaSeconds: eta || null,
      signatures: best.steps.length,
      needsEvmWallet: best.steps.some((s) => s.action.fromChainId !== SWAP_USDC.lifi!.chainId),
    };
  }
}
