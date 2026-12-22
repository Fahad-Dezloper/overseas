/** Testnet trading accounts (bots, scripted traders) whose fees are sponsored by the keeper. */
import { adapterClient, exchangeClient, TxSender, view, type Exchange } from "@orbitfx/sdk";
import { config, testnetServer } from "./env.js";
import { loadKeypair } from "./keys.js";

export interface Actor {
  name: string;
  address: string;
  sender: TxSender;
  exchange: Exchange.Client;
}

/**
 * An account that signs its own calls; with `sponsored`, every transaction is wrapped in a
 * fee-bump paid by the keeper account, so the actor spends no XLM on fees.
 */
export function actor(identity: string, { sponsored = true } = {}): Actor {
  const sender = new TxSender({
    server: testnetServer(),
    passphrase: config.testnet.passphrase,
    keypair: loadKeypair(identity),
    sponsor: sponsored ? loadKeypair(config.identities.keeper, "KEEPER_SECRET") : undefined,
  });
  return { name: identity, address: sender.publicKey, sender, exchange: exchangeClient(config.testnet, config.contracts.exchange, sender.clientOptions()) };
}

export const BOT_IDENTITIES = ["orbitfx-bot-1", "orbitfx-bot-2", "orbitfx-bot-3", "orbitfx-bot-4"];

/** Latest adapter price per market, skipping markets that are closed or stale. */
export async function quotes(markets: string[]): Promise<Map<string, bigint>> {
  const adapter = adapterClient(config.testnet, config.contracts.adapter);
  const out = new Map<string, bigint>();
  await Promise.all(
    markets.map(async (market) => {
      try {
        out.set(market, (await view("quote", () => adapter.quote({ market }))).price);
      } catch {
        // closed (weekend) or stale: not tradable right now
      }
    }),
  );
  return out;
}
