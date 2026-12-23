/** The Base route behind the app's `RemoteApi`: quotes, one signed Stellar transaction, and order tracking. */
import {
  gatewayClient, type OrderStatus, placeOrder, quoteBuy, QuoteError, quoteSell, readOrder, relayFee, REMOTE, type RemoteAsset,
  remoteAccount, remoteAsset, remoteHoldings, type RemoteNetwork, type RemoteQuote as SdkQuote, trackOrder, baseClient,
} from "@orbitfx/sdk";
import { rpc, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { bytesToHex, formatUnits, parseUnits } from "viem";
import type { NetworkId } from "../config";
import { findOrders } from "./discover";
import { loadOrders, rememberOrder, type StoredOrder } from "./history";
import { type RemoteApi, type RemoteOrder, type RemoteQuote, RemoteUnavailableError } from "./types";

/** Prices move, so a quote is only good for a short time. */
const QUOTE_LIFETIME = 30;
/** Typical time from signature to filled, from testnet runs. */
const ETA_SECONDS = { buy: 30, sell: 60 };
/** After this long an unfinished order is shown as delayed. */
const DELAYED_AFTER = 90;
/** The signed transaction can reach Stellar for 5 minutes. After this, one that is not there never will be. */
const NEVER_SENT_AFTER = 330;
const DAY = 86_400;

/** Orders whose state was read from the chains since the page opened. */
const checked = new Set<string>();

const USDC_DECIMALS = 6;
const usdc = (v: bigint) => formatUnits(v, USDC_DECIMALS);
const now = () => Math.floor(Date.now() / 1000);
const isLive = (net: RemoteNetwork) => Boolean(net.base.router && net.stellar.gateway && net.assets.length > 0);

function live(network: NetworkId): RemoteNetwork {
  const net = REMOTE[network];
  if (!isLive(net)) throw new RemoteUnavailableError();
  return net;
}

export const api: RemoteApi = {
  availability(network) {
    if (isLive(REMOTE[network])) return { ready: true };
    return {
      ready: false,
      reason: network === "mainnet" ? "Buying on Base is not open with real money yet. Prices and charts are live. Switch to Testnet to try it." : "Buying on Base is not available yet. Prices and charts are live.",
    };
  },

  async account(network, stellarAddress) {
    const net = live(network);
    const address = remoteAccount(net, stellarAddress)!;
    return { address, deployed: (await baseClient(net).getCode({ address })) !== undefined };
  },

  async holdings(network, stellarAddress) {
    const net = live(network);
    const held = (await remoteHoldings(net, stellarAddress))!;
    const assets = net.assets.map((a) => ({ assetId: a.symbol, amount: formatUnits(held.assets[a.symbol]!, a.decimals) })).filter((h) => Number(h.amount) > 0);
    return held.usdc > 0n ? [...assets, { assetId: "USDC", amount: usdc(held.usdc) }] : assets;
  },

  async quote({ network, assetId, side, amountIn, slippageBps }) {
    // Mainnet prices are real even while its orders are off.
    const net = REMOTE[network];
    const asset = remoteAsset(net, assetId);
    const q = side === "buy"
      ? await quoteBuy(net, asset, parseUnits(amountIn, USDC_DECIMALS), slippageBps)
      : await quoteSell(net, asset, parseUnits(amountIn, asset.decimals), slippageBps);
    return present(network, asset, q);
  },

  async buildOrder(quote, stellarAddress) {
    const net = live(quote.network);
    if (now() > quote.expiresAt) throw new QuoteError("no-liquidity", "This price has expired. Refresh it and try again.");
    const gateway = gatewayClient(net.stellar, net.stellar.gateway!, { publicKey: stellarAddress });
    return prepared(await placeOrder(gateway, stellarAddress, quote.context as SdkQuote));
  },

  async buildReturn(network, stellarAddress) {
    const net = live(network);
    const fee = await relayFee(net, "sell");
    const gateway = gatewayClient(net.stellar, net.stellar.gateway!, { publicKey: stellarAddress });
    return prepared(await gateway.recall({ user: stellarAddress, max_relay_fee: fee.max }));
  },

  async submitReturn(network, signedXdr) {
    const net = live(network);
    const server = new rpc.Server(net.stellar.rpcUrl);
    const tx = TransactionBuilder.fromXDR(signedXdr, net.stellar.passphrase);
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error("Stellar did not accept the transaction. Nothing was sent. Please try again.");
    const done = await server.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 1000 });
    if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error("Stellar has not confirmed this. Your USDC is still in your Base account.");
  },

  async submitOrder(quote, signedXdr) {
    const net = live(quote.network);
    const server = new rpc.Server(net.stellar.rpcUrl);
    const tx = TransactionBuilder.fromXDR(signedXdr, net.stellar.passphrase);
    const id = bytesToHex(tx.hash()).slice(2);
    const owner = tx instanceof Transaction ? tx.source : tx.innerTransaction.source;
    const stored: StoredOrder = {
      id, owner, network: quote.network, assetId: quote.assetId, side: quote.side, amountIn: quote.amountIn, expected: quote.received, createdAt: now(),
    };
    // Saved before sending: if the page closes now, the order can still be found.
    rememberOrder(stored);
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR") {
      rememberOrder({ ...stored, last: { ...base(stored), state: "failed", message: "Stellar did not accept the transaction. No money moved." } });
      throw new Error(`Stellar did not accept the transaction (${sent.errorResult?.result.type ?? "unknown"})`);
    }
    if (sent.status === "TRY_AGAIN_LATER") {
      rememberOrder({ ...stored, last: { ...base(stored), state: "failed", message: "Stellar was busy, so nothing was sent." } });
      throw new Error("Stellar is busy. Nothing was sent. Please try again.");
    }
    const done = await server.pollTransaction(id, { attempts: 40, sleepStrategy: () => 1000 });
    if (done.status === rpc.Api.GetTransactionStatus.FAILED) {
      rememberOrder({ ...stored, last: { ...base(stored), state: "failed", message: "The transaction failed on Stellar. No money moved." } });
      throw new Error("The transaction failed on Stellar. No money moved.");
    }
    // NOT_FOUND after 40 seconds is unusual but not final: tracking continues from the hash.
    return view(net, stored, { stage: "confirming" });
  },

  async orderStatus(network, id) {
    const stored = loadOrders(network).find((o) => o.id === id);
    if (!stored) throw new Error("This order is not known on this device");
    if (stored.last && isFinal(stored.last)) return stored.last;
    const net = live(network);
    const status = await trackOrder(net, id);
    const order = status.stage === "confirming" && (await neverHappened(net, stored)) ? dropped(stored) : view(net, stored, status);
    checked.add(id);
    rememberOrder({ ...stored, last: order });
    return order;
  },

  async orders(network, stellarAddress) {
    const net = live(network);
    const known = new Set(loadOrders(network).map((o) => o.id));
    // Best effort: without it the list still shows what this browser placed.
    for (const o of await findOrders(net, stellarAddress).catch(() => [])) if (!known.has(o.id)) rememberOrder(o);
    return loadOrders(network).filter((o) => o.owner === stellarAddress).map((o) => listed(net, o, checked.has(o.id)));
  },
};

function prepared(tx: { simulation?: rpc.Api.SimulateTransactionResponse; built?: Transaction }): { xdr: string } {
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) throw new Error(tx.simulation.error);
  if (!tx.built) throw new Error("The order could not be prepared");
  return { xdr: tx.built.toXDR() };
}

/** True once it is certain that the signed transaction failed or will never be on Stellar. */
async function neverHappened(net: RemoteNetwork, o: StoredOrder): Promise<boolean> {
  const age = now() - o.createdAt;
  // Stellar's nodes forget transactions after some days, so an old one says nothing.
  if (age < 20 || age > DAY) return false;
  const { status } = await new rpc.Server(net.stellar.rpcUrl).getTransaction(o.id);
  return status === rpc.Api.GetTransactionStatus.FAILED || (status === rpc.Api.GetTransactionStatus.NOT_FOUND && age > NEVER_SENT_AFTER);
}

const dropped = (o: StoredOrder): RemoteOrder => ({ ...base(o), state: "failed", message: "The transaction did not go through on Stellar. No money moved." });

function present(network: NetworkId, asset: RemoteAsset, q: SdkQuote): RemoteQuote {
  const out = q.side === "buy" ? asset.decimals : USDC_DECIMALS;
  const fees = [
    { label: "OrbitFX fee", amount: usdc(q.fees.orbit), hint: "0.20%, only if the order fills" },
    { label: "Network", amount: usdc(q.fees.relay), hint: `Moving the order between Stellar and Base. At most ${usdc(q.fees.maxRelay)} USDC, also charged if the order is refunded.` },
  ];
  if (q.fees.circle > 0n) fees.push({ label: "Circle transfer", amount: usdc(q.fees.circle), hint: "Charged by Circle to send USDC back quickly" });
  return {
    network, assetId: asset.symbol, side: q.side,
    amountIn: formatUnits(q.amountIn, q.side === "buy" ? USDC_DECIMALS : asset.decimals),
    received: formatUnits(q.amountOut, out),
    minimum: formatUnits(q.worstOut, out),
    priceImpactPct: q.impactBps / 100,
    fees,
    via: venueOf(asset, q.pool),
    etaSeconds: ETA_SECONDS[q.side],
    expiresAt: now() + QUOTE_LIFETIME,
    maxUsdc: asset.maxBuy,
    context: q,
  };
}

function venueOf(asset: RemoteAsset, pool: string): string {
  if (asset.demo) return "Uniswap on Base Sepolia";
  return pool.toLowerCase() === "0x57db0333fd91e67ebe9b8b21919024f3a297cc2c" ? "PancakeSwap on Base" : "Aerodrome on Base";
}

export const isFinal = (o: RemoteOrder) => o.state === "done" || o.state === "refunded" || o.state === "failed";

const base = (o: StoredOrder): RemoteOrder => ({
  id: o.id, network: o.network, assetId: o.assetId, side: o.side, amountIn: o.amountIn, expected: o.expected, state: "active", reached: {}, createdAt: o.createdAt,
});

/** Turns what the chains say into what the user sees. */
export function view(net: RemoteNetwork, stored: StoredOrder, s: OrderStatus, at = now()): RemoteOrder {
  const order = base(stored);
  const seen = stored.last?.reached ?? {};
  const reach = (stage: keyof RemoteOrder["reached"], href?: string) => {
    order.reached[stage] = { at: seen[stage]?.at ?? at, href };
  };
  order.reached.signed = { at: stored.createdAt, href: net.stellar.explorerTx + stored.id };
  if (!s.outbound && s.stage === "confirming") return late(order, at);

  reach("bridged");
  if (s.expired) {
    return { ...order, state: "failed", message: "The price did not reach your minimum in time, so nothing was sold. You still hold the asset on Base." };
  }
  if (!s.execution) return late(order, at, s.outbound && readOrder(s.outbound.message)?.deadline);

  const { outcome, hash, sentHome } = s.execution;
  const proof = `${net.base.explorer}/tx/${hash}`;
  const asset = remoteAsset(net, stored.assetId);
  switch (outcome.kind) {
    case "bought":
      reach("swapped", proof);
      reach("done", proof);
      return { ...order, state: "done", received: formatUnits(outcome.received, asset.decimals) };
    case "sold":
      reach("swapped", proof);
      if (s.stage !== "done") return late(order, at);
      reach("done", proof);
      return { ...order, state: "done", received: usdc(sentHome) };
    case "refunded": {
      const refund = { amount: usdc(sentHome), href: proof };
      const why = "The price stayed past your minimum, so nothing was bought.";
      return s.stage === "done"
        ? { ...order, state: "refunded", refund, message: why }
        : { ...order, state: "refunding", refund, message: why };
    }
    default:
      return { ...order, state: "failed", message: "The order could not be read. Your USDC is in your Base account. Bring it back from Portfolio." };
  }
}

/** An order in the list. What happened while nobody looked is unknown, so an old order is not called delayed on a guess. */
export function listed(net: RemoteNetwork, o: StoredOrder, isChecked: boolean, at = now()): RemoteOrder {
  const order = o.last ?? view(net, o, { stage: "confirming" }, at);
  if (isFinal(order) || isChecked || at - o.createdAt < DELAYED_AFTER) return order;
  return { ...order, state: "checking", message: undefined };
}

function late(order: RemoteOrder, at: number, deadline?: number): RemoteOrder {
  if (at - order.createdAt < DELAYED_AFTER) return order;
  const message = !deadline
    ? "This is taking longer than usual. Your money is safe and there is nothing you need to do."
    : order.side === "buy"
      ? at <= deadline
        ? "Waiting for the price to come back to your minimum. If it does not within 5 minutes of ordering, your USDC returns to your wallet."
        : "The price did not reach your minimum in time. Your USDC will be sent back to your wallet."
      : "Waiting for the price to come back to your minimum. If it does not, nothing is sold and you keep the asset.";
  return { ...order, state: "delayed", message };
}
