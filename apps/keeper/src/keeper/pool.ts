/**
 * Transaction sources for the keeper: the keeper account plus optional channel accounts
 * (`orbitfx-keeper-ch1..3`, see scripts/setup-actors.sh). Executions are permissionless and pay
 * the execution fee to the `executor` argument, so any channel can submit them while every fee
 * still goes to the keeper. Each account keeps its own sequence queue; work goes to the least busy.
 */
import { exchangeClient, TxSender, type Exchange } from "@orbitfx/sdk";
import { config, testnetServer } from "../lib/env.js";
import { loadKeypair } from "../lib/keys.js";

export interface Lane {
  sender: TxSender;
  exchange: Exchange.Client;
  busy: number;
}

export function keeperLanes(channels = Number(process.env.KEEPER_CHANNELS ?? 3)): { executor: string; lanes: Lane[] } {
  const server = testnetServer();
  const identities = [config.identities.keeper, ...Array.from({ length: channels }, (_, i) => `${config.identities.keeper}-ch${i + 1}`)];
  const lanes: Lane[] = [];
  for (const [i, id] of identities.entries()) {
    let keypair;
    try {
      keypair = loadKeypair(id, i === 0 ? "KEEPER_SECRET" : undefined);
    } catch (e) {
      if (i === 0) throw e;
      continue; // channel not created: run with fewer lanes
    }
    const sender = new TxSender({ server, passphrase: config.testnet.passphrase, keypair });
    lanes.push({ sender, exchange: exchangeClient(config.testnet, config.contracts.exchange, sender.clientOptions()), busy: 0 });
  }
  return { executor: lanes[0]!.sender.publicKey, lanes };
}

export async function onLeastBusy<T>(lanes: Lane[], work: (lane: Lane) => Promise<T>): Promise<T> {
  const lane = lanes.reduce((a, b) => (b.busy < a.busy ? b : a));
  lane.busy++;
  try {
    return await work(lane);
  } finally {
    lane.busy--;
  }
}
