/**
 * Delivers orders between Stellar and Base.
 *
 * It holds no user money and cannot change an order: it pays gas to hand over messages Circle signed, and
 * is paid from the order. Anyone can run it. If it stops, orders wait and nothing is lost.
 */
import {
  baseClient, contractErrorCode, expiresAtBlock, FEE_BID, isDelivered, isHome, orderEvents, quotePools, readExecution, readOrder, relayFee,
  requestReattestation, type Attested, type RemoteNetwork, routerAbi, type SignedOrder, sleep, trackOrder,
} from "@overseas/sdk";
import { Contract, type Keypair, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { type Account, createWalletClient, erc20Abi, type Hash, type Hex, hexToBytes, http, isAddressEqual, type WalletClient } from "viem";
import { base, baseSepolia } from "viem/chains";
import type { Logger } from "../lib/log.js";
import { buyInput, decide } from "./decide.js";
import { isClosed, type Job, type Store } from "./store.js";

/** Most gas an order may use. Listed markets need about a third of it. If it runs out, nothing has happened. */
const EXECUTE_GAS = 1_700_000n;
const TICK_MS = 2_500;
/** About 2 seconds, so a short reorganisation of Base cannot make us forget an order. */
const CONFIRMATIONS = 10;
/** Stellar RPC keeps about a week of events. On a first start, look back one day. */
const FIRST_LOOKBACK_LEDGERS = 17_280;

export interface RelayOptions {
  net: RemoteNetwork;
  /** Pays gas on Base. */
  account: Account;
  /** Pays fees on Stellar. */
  stellar: Keypair;
  store: Store;
  log: Logger;
  subsidise: boolean;
}

export class Relay {
  /** Goes up whenever a step ends, well or badly. One that stands still is stuck. */
  steps = 0;
  private stopped = false;
  private readonly client;
  private readonly wallet: WalletClient;
  private readonly server: rpc.Server;

  constructor(private readonly o: RelayOptions) {
    if (!o.net.base.router || !o.net.stellar.gateway) throw new Error(`The Base route is not deployed on ${o.net.id}`);
    this.client = baseClient(o.net);
    this.wallet = createWalletClient({ account: o.account, chain: o.net.id === "mainnet" ? base : baseSepolia, transport: http(o.net.base.rpcUrl) });
    this.server = new rpc.Server(o.net.stellar.rpcUrl);
  }

  stop(): void {
    this.stopped = true;
  }

  async run(): Promise<void> {
    while (!this.stopped) {
      try {
        await this.tick();
      } catch (e) {
        this.o.log.error("tick failed", { error: message(e) });
      }
      this.steps++;
      await sleep(TICK_MS);
    }
  }

  /**
   * One pass: move each open order a step forward. Transactions go out one at a time. New orders are looked
   * for before every step, so a backlog after a restart does not keep a new customer waiting.
   */
  async tick(): Promise<void> {
    const seen = new Set<string>();
    for (;;) {
      await this.discover();
      const job = this.o.store.open().find((j) => !seen.has(j.stellarTx));
      if (!job) return;
      seen.add(job.stellarTx);
      try {
        await this.advance(job);
        job.failures = 0;
        delete job.lastError;
      } catch (e) {
        job.failures++;
        job.lastError = message(e);
        // Retried for as long as it takes, ever more slowly: a message that is attested stays valid.
        job.notBefore = Date.now() + Math.min(2_000 * 2 ** job.failures, 10 * 60_000);
        this.o.log.error("order step failed", { tx: job.stellarTx, failures: job.failures, error: job.lastError });
      }
      this.o.store.save();
      this.steps++;
    }
  }

  private async discover(): Promise<void> {
    const { store, net, log } = this.o;
    const latest = (await this.server.getLatestLedger()).sequence;
    const health = await this.server.getHealth();
    let from = store.data.ledger ? store.data.ledger + 1 : latest - FIRST_LOOKBACK_LEDGERS;
    from = Math.max(from, health.oldestLedger + 1);
    for await (const { events, through } of orderEvents(this.server, { gateway: net.stellar.gateway!, from, to: latest })) {
      for (const e of events) if (store.add(e.txHash)) log.info("order found", { tx: e.txHash });
      // Moved forward only after its orders are stored, so a crash or a lost connection skips nothing.
      store.data.ledger = through;
      store.save();
    }
  }

  private async advance(job: Job): Promise<void> {
    const { net, log } = this.o;
    const before = job.status?.stage;
    job.status = await trackOrder(net, job.stellarTx, job.status);
    if (job.status.stage === "delivering" && job.status.outbound) await this.deliver(job, job.status.outbound);
    if (job.status.stage === "returning" && job.status.homebound) await this.bringHome(job, job.status.homebound);
    if (job.status.stage !== before || isClosed(job)) {
      log.info("order", { tx: job.stellarTx, stage: job.status.stage, outcome: job.status.execution?.outcome.kind, dropped: job.dropped });
    }
  }

  private async deliver(job: Job, m: Attested): Promise<void> {
    const { net, log } = this.o;
    const router = net.base.router!;
    const order = readOrder(m.message);
    if (!order) {
      job.dropped = "not an order";
      return;
    }
    if (await this.renewIfExpired(m, await this.client.getBlockNumber())) {
      delete job.status!.outbound;
      throw new Error("Circle's signature expired; asked for a new one");
    }
    const token = order.action === "return" ? net.base.usdc : order.token;
    const accountBalance = async () => {
      const account = await this.client.readContract({ address: router, abi: routerAbi, functionName: "accountOf", args: [order.owner] });
      return this.client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
    };
    const [balance, fee] = await Promise.all([
      order.action === "buy" ? 0n : accountBalance(),
      relayFee(net, order.action === "buy" ? "buy" : "sell", this.client),
    ]);
    const quote = await this.quote(order, fee.expected);
    const decision = decide({ order, now: Math.floor(Date.now() / 1000), quote, balance, cost: fee.expected, subsidise: this.o.subsidise });
    if (decision.do === "drop") {
      job.dropped = decision.why;
      return;
    }
    if (decision.do === "wait") {
      // Check often while the price can still come back, and rarely for an order that does not pay its way.
      job.notBefore = Date.now() + (Date.now() / 1000 > order.deadline + 60 ? 10 * 60_000 : 5_000);
      return;
    }

    const call = {
      address: router, abi: routerAbi, functionName: "execute", args: [m.message, m.attestation, decision.relayFee], account: this.o.account, gas: EXECUTE_GAS,
    } as const;
    await this.client.simulateContract(call); // a certain failure costs nothing this way
    const hash = await this.wallet.writeContract({ ...call, chain: this.wallet.chain });
    log.info("sent to Base", { tx: job.stellarTx, base: hash });
    await this.confirm(job, hash, m.nonce);
  }

  private async confirm(job: Job, hash: Hash, nonce: Hex): Promise<void> {
    const receipt = await this.client.waitForTransactionReceipt({ hash, confirmations: CONFIRMATIONS, timeout: 60_000 });
    if (receipt.status !== "success") {
      // Someone else may have delivered it first, which is fine.
      if (await isDelivered(this.o.net, nonce, this.client)) return;
      throw new Error(`Base transaction ${hash} failed`);
    }
    const execution = readExecution(this.o.net, receipt, nonce) ?? undefined;
    job.status = { ...job.status!, execution, stage: execution && execution.sentHome === 0n ? "done" : "returning" };
  }

  private async quote(order: SignedOrder, cost: bigint): Promise<bigint> {
    if (order.action === "return") return 0n;
    // Only listed tokens: an unknown token's code could waste our gas on purpose.
    const asset = this.o.net.assets.find((a) => isAddressEqual(a.token, order.token));
    if (!asset) return 0n;
    const { usdc } = this.o.net.base;
    const swap = order.action === "buy"
      ? { pool: order.pool, tokenIn: usdc, tokenOut: order.token, amountIn: buyInput(order, cost) }
      : { pool: order.pool, tokenIn: order.token, tokenOut: usdc, amountIn: order.amount };
    const [out] = await quotePools(this.client, [swap]);
    return out ?? 0n;
  }

  /** Circle's fast signatures last about a day. After a long outage it has to sign again. */
  private async renewIfExpired(m: Attested, height: bigint): Promise<boolean> {
    const last = expiresAtBlock(m.message);
    if (last === 0n || height < last) return false;
    await requestReattestation(this.o.net, m.nonce);
    return true;
  }

  /** Pays the returned USDC out on Stellar. Circle's forwarder sends it to the address inside the message. */
  private async bringHome(job: Job, m: Attested): Promise<void> {
    const { net, stellar } = this.o;
    const source = await this.server.getAccount(stellar.publicKey());
    const call = new Contract(net.stellar.forwarder).call(
      "mint_and_forward", xdr.ScVal.scvBytes(hexToBytes(m.message)), xdr.ScVal.scvBytes(hexToBytes(m.attestation)),
    );
    const tx = new TransactionBuilder(source, { fee: FEE_BID, networkPassphrase: net.stellar.passphrase }).addOperation(call).setTimeout(60).build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      if (await isHome(net, m.nonce)) {
        job.status!.stage = "done";
        return;
      }
      if (await this.renewIfExpired(m, BigInt(sim.latestLedger))) {
        delete job.status!.homebound;
        throw new Error("Circle's signature expired; asked for a new one");
      }
      throw new Error(`Stellar refused the payout (code ${contractErrorCode(sim.error) ?? "unknown"}): ${sim.error.slice(0, 200)}`);
    }
    const ready = rpc.assembleTransaction(tx, sim).build();
    ready.sign(stellar);
    const sent = await this.server.sendTransaction(ready);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") throw new Error(`Stellar did not accept the payout: ${sent.status}`);
    const result = await this.server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Stellar payout ${sent.hash}: ${result.status}`);
    job.mintTx = sent.hash;
    job.status!.stage = "done";
    this.o.log.info("paid out on Stellar", { tx: job.stellarTx, payout: sent.hash });
  }
}

const message = (e: unknown) => {
  if (!(e instanceof Error)) return String(e).slice(0, 400);
  const { shortMessage, details } = e as { shortMessage?: string; details?: string };
  return [shortMessage ?? e.message, details].filter(Boolean).join(" ").slice(0, 400);
};
