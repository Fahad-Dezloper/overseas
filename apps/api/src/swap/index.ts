import { Horizon } from "@stellar/stellar-sdk";
import { NETWORKS } from "@orbitfx/sdk";
import { config } from "../config.js";
import { Lifi } from "./lifi.js";
import { nearQuote } from "./near.js";
import { readReference } from "./reference.js";
import { SwapService } from "./service.js";
import { stellarQuote } from "./stellar.js";

export { BadRequest, type SwapService } from "./service.js";

export function createSwapService(): SwapService {
  const horizon = new Horizon.Server(NETWORKS.mainnet.horizonUrl);
  const lifi = new Lifi(config.swap.lifiApiKey);
  const refs = new Map<string, { at: number; value: ReturnType<typeof readReference> }>();
  return new SwapService(
    {
      "stellar-dex": (from, to, amount) => stellarQuote(horizon, from, to, amount),
      "near-intents": (from, to, amount) => nearQuote(config.swap.near, from, to, amount),
      lifi: (from, to, amount) => lifi.quote(from, to, amount),
    },
    (i) => {
      const hit = refs.get(i.id);
      if (hit && Date.now() - hit.at < 60_000) return hit.value;
      const value = readReference(config.mainnetRpcUrl, i.reference!);
      refs.set(i.id, { at: Date.now(), value });
      value.catch(() => refs.delete(i.id));
      return value;
    },
  );
}
