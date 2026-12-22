/**
 * Mainnet loop scanner for `/arb`. Read-only: Horizon path finding, nothing is signed or sent.
 * One scan makes ~70 Horizon requests, so it runs on its own slow timer and `/arb` serves the
 * latest result.
 */
import { MAINNET_PIVOTS, MAINNET_USDC, NETWORKS, scanLoops, type LoopReport } from "@orbitfx/sdk";
import { Horizon } from "@stellar/stellar-sdk";

export interface ArbSnapshot {
  scannedAt: string | null;
  network: "mainnet";
  reports: LoopReport[];
  error: string | null;
}

export class ArbScanner {
  snapshot: ArbSnapshot = { scannedAt: null, network: "mainnet", reports: [], error: null };
  private readonly horizon = new Horizon.Server(NETWORKS.mainnet.horizonUrl);
  private stopped = false;

  constructor(private readonly everyMs: number) {}

  start(): void {
    const run = async () => {
      try {
        this.snapshot = { scannedAt: new Date().toISOString(), network: "mainnet", reports: await scanLoops(this.horizon, MAINNET_USDC, MAINNET_PIVOTS), error: null };
      } catch (e) {
        this.snapshot = { ...this.snapshot, error: e instanceof Error ? e.message : String(e) };
      }
      if (!this.stopped) setTimeout(run, this.everyMs);
    };
    void run();
  }

  stop(): void {
    this.stopped = true;
  }
}

/** JSON shape for `/arb`: drop the XDR asset objects, keep codes. */
export function arbJson(s: ArbSnapshot) {
  const quote = ({ pathAssets: _, ...q }: LoopReport["quotes"][number]) => q;
  return {
    ...s,
    note: "Read-only scan of Stellar mainnet order books and AMMs: USDC → X → … → USDC loops via Horizon strict-send path finding. Profit is after the network fee.",
    reports: s.reports.map((r) => ({ pivot: r.pivot, maxProfitableSize: r.maxProfitableSize, best: r.best && quote(r.best), quotes: r.quotes.map(quote) })),
  };
}
