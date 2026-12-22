/**
 * Testnet faucet: sends test USDC (a classic payment from `orbitfx-faucet`) to an account that
 * already holds the USDC trustline. One payment per address and per client IP per cooldown.
 * The faucet key is read from the stellar CLI keystore at startup; without it the faucet is off.
 */
import { execFileSync } from "node:child_process";
import { TESTNET } from "@orbitfx/sdk";
import { Asset, BASE_FEE, Horizon, Keypair, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";

export interface FaucetResult {
  status: number;
  body: Record<string, unknown>;
}

export class Faucet {
  private readonly last = new Map<string, number>();
  private readonly horizon = new Horizon.Server(TESTNET.horizonUrl);
  private readonly asset: Asset;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly keypair: Keypair | undefined,
    private readonly amount: string,
    private readonly cooldownMs: number,
  ) {
    const [code, issuer] = TESTNET.usdcAsset.split(":");
    this.asset = new Asset(code!, issuer!);
  }

  static fromKeystore(identity: string, amount: string, cooldownMs: number): Faucet {
    let keypair: Keypair | undefined;
    try {
      keypair = Keypair.fromSecret(process.env.FAUCET_SECRET || execFileSync("stellar", ["keys", "show", identity], { encoding: "utf8" }).trim());
    } catch {
      keypair = undefined;
    }
    return new Faucet(keypair, amount, cooldownMs);
  }

  get enabled(): boolean {
    return this.keypair !== undefined;
  }

  /** Seconds until `keys` may use the faucet again (0 = now). */
  waitSeconds(keys: string[], now = Date.now()): number {
    const next = Math.max(0, ...keys.map((k) => (this.last.get(k) ?? -Infinity) + this.cooldownMs));
    return Math.max(0, Math.ceil((next - now) / 1000));
  }

  async send(address: unknown, ip: string): Promise<FaucetResult> {
    if (!this.keypair) return { status: 503, body: { error: "faucet not configured on this server" } };
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) return { status: 400, body: { error: "address must be a G... account" } };
    const keys = [`a:${address}`, `ip:${ip}`];
    const wait = this.waitSeconds(keys);
    if (wait > 0) return { status: 429, body: { error: "rate limited", retryAfterSeconds: wait } };
    let account;
    try {
      account = await this.horizon.loadAccount(address);
    } catch {
      return { status: 400, body: { error: "account does not exist on testnet (fund it with friendbot first)" } };
    }
    const trusts = account.balances.some((b) => "asset_code" in b && b.asset_code === this.asset.getCode() && b.asset_issuer === this.asset.getIssuer());
    if (!trusts) return { status: 400, body: { error: `add a trustline to ${TESTNET.usdcAsset} first` } };
    keys.forEach((k) => this.last.set(k, Date.now()));
    // One sequence number: payments go out one at a time.
    const run = this.queue.then(() => this.pay(address));
    this.queue = run.catch(() => undefined);
    try {
      const hash = await run;
      return { status: 200, body: { network: "testnet", asset: TESTNET.usdcAsset, amount: this.amount, to: address, tx: hash } };
    } catch (e) {
      keys.forEach((k) => this.last.delete(k));
      return { status: 502, body: { error: e instanceof Error ? e.message : String(e) } };
    }
  }

  private async pay(to: string): Promise<string> {
    const source = await this.horizon.loadAccount(this.keypair!.publicKey());
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase })
      .addOperation(Operation.payment({ destination: to, asset: this.asset, amount: this.amount }))
      .setTimeout(60)
      .build();
    tx.sign(this.keypair!);
    return (await this.horizon.submitTransaction(tx)).hash;
  }
}
