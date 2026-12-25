/**
 * Independent prices from Chainlink's contracts on Base. No order is filled at these prices: they are what a
 * quote is compared with, so a pool with a wrong or manipulated price is noticed.
 */
import { baseClient, REMOTE } from "@overseas/sdk";
import { parseAbi } from "viem";
import { assetsOf, type Asset } from "./assets";

export interface Reference {
  price: number;
  /** Unix seconds of Chainlink's last update. */
  updatedAt: number;
}

const abi = parseAbi(["function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)"]);
const DECIMALS = 8;
/** Allowance on top of a feed's own schedule before its price counts as old. */
const GRACE_SECONDS = 3_600;

/** Null when the price is missing, nonsense, or older than the feed promises. */
export function readRound(answer: bigint, updatedAt: bigint, maxAge: number, now: number): Reference | null {
  const at = Number(updatedAt);
  return answer > 0n && at > 0 && now - at <= maxAge + GRACE_SECONDS ? { price: Number(answer) / 10 ** DECIMALS, updatedAt: at } : null;
}

/** By asset id. An asset without a usable price is left out. */
export async function fetchReferences(): Promise<Record<string, Reference>> {
  const client = baseClient(REMOTE.mainnet);
  const list = assetsOf("mainnet").filter((a): a is Asset & Required<Pick<Asset, "feed">> => !!a.feed);
  const rounds = await Promise.allSettled(list.map((a) => client.readContract({ address: a.feed.address, abi, functionName: "latestRoundData" })));
  const failed = rounds.find((r) => r.status === "rejected");
  if (failed && rounds.every((r) => r.status === "rejected")) throw failed.reason;
  const now = Date.now() / 1000;
  const out: Record<string, Reference> = {};
  rounds.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const ref = readRound(r.value[1], r.value[3], list[i]!.feed.heartbeat, now);
    if (ref) out[list[i]!.id] = ref;
  });
  return out;
}
