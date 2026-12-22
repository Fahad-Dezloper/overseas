/**
 * NEAR Intents 1Click, dry quotes only: `dry: true` never creates a deposit address, so nothing can
 * be sent. https://docs.near-intents.org
 */
import { fromUnits, toUnits, type RawQuote, type SwapToken } from "@orbitfx/sdk";
import { getJson, NoQuote } from "./http.js";

const URL_QUOTE = "https://1click.chaindefuser.com/v0/quote";
const SLIPPAGE_BPS = 100;

export interface NearConfig {
  apiKey: string;
  /** The API validates addresses even on dry quotes (a Stellar one needs a USDC trustline). Never receives funds. */
  stellarAddress: string;
  evmAddress: string;
}

interface Body {
  quote?: { amountOut: string; minAmountOut: string; timeEstimate?: number };
  message?: string;
}

export async function nearQuote(cfg: NearConfig, from: SwapToken, to: SwapToken, amount: string): Promise<Omit<RawQuote, "token">> {
  const addressOn = (t: SwapToken) => (t.chain === "stellar" ? cfg.stellarAddress : cfg.evmAddress);
  const { status, body } = await getJson<Body>(URL_QUOTE, {
    method: "POST",
    headers: cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {},
    body: JSON.stringify({
      dry: true,
      swapType: "EXACT_INPUT",
      slippageTolerance: SLIPPAGE_BPS,
      originAsset: from.near,
      destinationAsset: to.near,
      amount: toUnits(amount, from.decimals).toString(),
      depositType: "ORIGIN_CHAIN",
      ...(from.chain === "stellar" ? { depositMode: "MEMO" } : {}),
      refundTo: addressOn(from),
      refundType: "ORIGIN_CHAIN",
      recipient: addressOn(to),
      recipientType: "DESTINATION_CHAIN",
      deadline: new Date(Date.now() + 3_600_000).toISOString(),
    }),
  });
  const q = body.quote;
  if (!q) throw new NoQuote(status === 429 ? "Rate limited, try again shortly" : /liquidity|NO_QUOTE/i.test(body.message ?? "") ? "No liquidity at this size" : `Unavailable (${status})`);
  const evm = from.chain !== "stellar";
  return {
    venue: "near-intents",
    via: ["1Click"],
    amountOut: fromUnits(q.amountOut, to.decimals),
    minOut: fromUnits(q.minAmountOut, to.decimals),
    gasUsd: 0,
    etaSeconds: q.timeEstimate ?? null,
    signatures: 1,
    needsEvmWallet: evm,
  };
}
