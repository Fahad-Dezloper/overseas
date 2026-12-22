/** Independent USD price from Reflector on mainnet (read-only simulation). */
import { NETWORKS, oracleClient, PRICE_SCALE, REFLECTOR_MAINNET, view, type OracleSource } from "@orbitfx/sdk";

export interface Reference {
  usd: number;
  timestamp: number;
}

/** Reflector publishes every 5 minutes; anything older than this is not used as a check. */
const MAX_AGE_SECONDS = 900;

export async function readReference(rpcUrl: string, source: OracleSource): Promise<Reference | null> {
  if (source.feed === "reflector-dex") throw new Error("a DEX price is not independent of the routes");
  const net = { rpcUrl, passphrase: NETWORKS.mainnet.passphrase };
  const id = source.feed === "reflector-fx" ? REFLECTOR_MAINNET.fx : REFLECTOR_MAINNET.cex;
  const pd = await view("lastprice", () => oracleClient(net, id).lastprice({ asset: { tag: "Other", values: [source.symbol] } }));
  if (!pd) return null;
  const timestamp = Number(pd.timestamp);
  if (Date.now() / 1000 - timestamp > MAX_AGE_SECONDS) return null;
  return { usd: Number(pd.price) / Number(PRICE_SCALE), timestamp };
}
