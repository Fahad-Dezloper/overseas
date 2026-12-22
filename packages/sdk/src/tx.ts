/**
 * Submitting contract calls: simulate, sign, optionally wrap in a fee-bump paid by a sponsor, send,
 * and wait for the result. One `TxSender` per account serialises its transactions so sequence
 * numbers never collide; transient failures (bad sequence, try-again-later, timeouts) are retried.
 */
import { contract, FeeBumpTransaction, Keypair, rpc, scValToNative, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { ContractCallError, contractErrorCode, exchangeCodeByName } from "./errors.js";

type Assembled<T> = contract.AssembledTransaction<T>;

export interface SentResult<T> {
  hash: string;
  /** Decoded return value; `Result` values are unwrapped (an `Err` throws). */
  value: Unwrapped<T>;
  ledger: number;
}

export type Unwrapped<T> = T extends contract.Result<infer V, infer _E> ? V : T;

interface ResultLike {
  isErr(): boolean;
  unwrap(): unknown;
  unwrapErr(): { message: string };
}

function isResult(v: unknown): v is ResultLike {
  return typeof v === "object" && v !== null && "isErr" in v && typeof (v as ResultLike).isErr === "function";
}

/** Unwrap a generated-client value; an exchange `Err` becomes a `ContractCallError`. */
export function unwrap<T>(method: string, v: T): Unwrapped<T> {
  if (isResult(v)) {
    if (v.isErr()) {
      const name = v.unwrapErr().message;
      throw new ContractCallError(exchangeCodeByName(name) ?? -1, method, name);
    }
    return v.unwrap() as Unwrapped<T>;
  }
  return v as Unwrapped<T>;
}

/** Read-only call: simulate and return the decoded value. Throws `ContractCallError` on contract errors. */
export async function view<T>(method: string, call: () => Promise<Assembled<T>>, attempts = 4): Promise<Unwrapped<T>> {
  for (let i = 1; ; i++) {
    try {
      return simulated(method, await call());
    } catch (e) {
      const err = asContractError(method, e);
      if (err instanceof ContractCallError || i >= attempts || !isTransient(err)) throw err;
      await sleep(500 * 2 ** (i - 1) + Math.random() * 500);
    }
  }
}

function isTransient(err: unknown): boolean {
  const text = err instanceof Error ? err.message : typeof err === "object" && err !== null && "message" in err ? String((err as { message: unknown }).message) : String(err);
  return TRANSIENT.test(text);
}

/**
 * Decoded result of a simulated transaction. A failed simulation throws `ContractCallError` with
 * the code from the host error (the SDK's own `Err` values carry no code).
 */
function simulated<T>(method: string, tx: Assembled<T>): Unwrapped<T> {
  const sim = tx.simulation;
  if (sim && rpc.Api.isSimulationError(sim)) {
    const code = contractErrorCode(sim.error);
    if (code !== undefined) throw new ContractCallError(code, method);
    throw new Error(`${method}: simulation failed: ${sim.error}`);
  }
  return unwrap(method, tx.result);
}

export function asContractError(method: string, e: unknown): unknown {
  if (e instanceof ContractCallError) return e;
  const code = contractErrorCode(e);
  return code === undefined ? e : new ContractCallError(code, method);
}

export interface SendOptions {
  /** Rewrite the simulated transaction before signing (e.g. `padIdFootprint`). */
  adjust?: (tx: Transaction) => Transaction;
}

export interface TxSenderOptions {
  server: rpc.Server;
  passphrase: string;
  keypair: Keypair;
  /** Pays the fee through a fee-bump transaction, so `keypair` needs no XLM for fees. */
  sponsor?: Keypair;
  /** Attempts for transient failures (default 6). */
  attempts?: number;
}

/**
 * Retried by rebuilding: sequence races, RPC hiccups, and footprint or budget misses. Those happen
 * when another transaction changes state between simulation and inclusion (e.g. two traders'
 * `request_open` racing for the same new order id); re-simulating fixes it.
 */
const TRANSIENT = /outside of the footprint|exceeds amount specified|preflight queue full|-32004|txBadSeq|TRY_AGAIN_LATER|timeout|ETIMEDOUT|ECONNRESET|socket hang up|503|502|429|DUPLICATE|NotFound.*account/i;

export class TxSender {
  readonly publicKey: string;
  readonly signer: ReturnType<typeof contract.basicNodeSigner>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: TxSenderOptions) {
    this.publicKey = opts.keypair.publicKey();
    this.signer = contract.basicNodeSigner(opts.keypair, opts.passphrase);
  }

  /** Options to pass to a generated client so it builds transactions for this account. */
  clientOptions(): Pick<contract.ClientOptions, "publicKey" | "signTransaction" | "signAuthEntry"> {
    return { publicKey: this.publicKey, ...this.signer };
  }

  /**
   * Build (via `build`, which must simulate), sign and submit. Calls are queued per sender.
   * Contract errors throw `ContractCallError` immediately; transient errors rebuild and retry.
   */
  send<T>(method: string, build: () => Promise<Assembled<T>>, opts: SendOptions = {}): Promise<SentResult<T>> {
    const run = this.queue.then(() => this.sendWithRetry(method, build, opts));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async sendWithRetry<T>(method: string, build: () => Promise<Assembled<T>>, opts: SendOptions): Promise<SentResult<T>> {
    const attempts = this.opts.attempts ?? 6;
    for (let i = 1; ; i++) {
      try {
        return await this.sendOnce(method, build, opts);
      } catch (e) {
        const err = asContractError(method, e);
        if (err instanceof ContractCallError || !isTransient(err) || i >= attempts) throw err;
        await sleep(1000 * 2 ** (i - 1) + Math.random() * 1000);
      }
    }
  }

  private async signAssembled<T>(method: string, tx: Assembled<T>): Promise<Transaction> {
    await tx.sign({ signTransaction: this.signer.signTransaction });
    if (!tx.signed) throw new Error(`${method}: transaction was not signed`);
    return tx.signed;
  }

  /** `AssembledTransaction.sign` rebuilds from the simulation, which would undo `adjust`, so sign directly. */
  private signAdjusted<T>(method: string, tx: Assembled<T>, adjust: (tx: Transaction) => Transaction): Transaction {
    if (!tx.built) throw new Error(`${method}: transaction was not built`);
    const adjusted = adjust(tx.built);
    adjusted.sign(this.opts.keypair);
    return adjusted;
  }

  private async sendOnce<T>(method: string, build: () => Promise<Assembled<T>>, opts: SendOptions): Promise<SentResult<T>> {
    const tx = await build();
    // Surfaces simulation errors before anything is signed.
    simulated(method, tx);
    const inner = opts.adjust ? this.signAdjusted(method, tx, opts.adjust) : await this.signAssembled(method, tx);
    const envelope = this.opts.sponsor ? this.feeBump(inner, this.opts.sponsor) : inner;
    const sent = await this.opts.server.sendTransaction(envelope);
    if (sent.status === "ERROR") {
      const detail = sent.errorResult?.result.type ?? "unknown";
      throw new Error(`${method}: send failed: ${detail}`);
    }
    if (sent.status === "TRY_AGAIN_LATER") throw new Error(`${method}: TRY_AGAIN_LATER`);
    const final = await this.opts.server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
    if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      if (final.status === rpc.Api.GetTransactionStatus.FAILED) {
        const detail = failureDetail(final);
        const code = contractErrorCode(detail);
        if (code !== undefined) throw new ContractCallError(code, method, `tx ${sent.hash}`);
        throw new Error(`${method}: transaction ${sent.hash} failed: ${final.resultXdr.result.type}${detail ? `: ${detail}` : ""}`);
      }
      throw new Error(`${method}: transaction ${sent.hash} ${final.status}`);
    }
    const ret = final.returnValue ?? xdr.ScVal.scvVoid();
    const value = unwrap(method, tx.options.parseResultXdr(ret) as T);
    return { hash: sent.hash, value, ledger: final.ledger };
  }

  private feeBump(inner: Transaction, sponsor: Keypair): FeeBumpTransaction {
    const bump = TransactionBuilder.buildFeeBumpTransaction(sponsor, "10000", inner, this.opts.passphrase);
    bump.sign(sponsor);
    return bump;
  }
}

/** Error and log messages from a failed transaction's diagnostic events. */
function failureDetail(res: rpc.Api.GetFailedTransactionResponse): string {
  const messages: string[] = [];
  for (const e of res.diagnosticEventsXdr ?? []) {
    const body = e.event.body.value;
    const topic = body.topics[0];
    if (!topic || topic.type !== "scvSymbol" || !["error", "host_fn_failed"].includes(String(topic.sym))) continue;
    try {
      const parts = [...body.topics.slice(1), body.data].map((v) => scValToNative(v) as unknown);
      messages.push(JSON.stringify(parts, (_k, v) => (typeof v === "bigint" ? v.toString() : isContractError(v) ? `Error(Contract, #${v.code})` : v)));
    } catch {
      // undecodable diagnostic: skip
    }
  }
  return messages.join("; ").slice(0, 800);
}

function isContractError(v: unknown): v is { type: "contract"; code: number } {
  return typeof v === "object" && v !== null && (v as { type?: unknown }).type === "contract" && typeof (v as { code?: unknown }).code === "number";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
