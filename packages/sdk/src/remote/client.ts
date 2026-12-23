/** Read-only connections. */
import { type Address, createPublicClient, erc20Abi, http, type PublicClient } from "viem";
import { base, baseSepolia } from "viem/chains";
import { remoteAccount } from "./account.js";
import type { RemoteNetwork } from "./network.js";

const clients = new Map<string, PublicClient>();

export function baseClient(net: RemoteNetwork, rpcUrl = net.base.rpcUrl): PublicClient {
  let client = clients.get(rpcUrl);
  if (!client) {
    client = createPublicClient({
      chain: net.base.chainId === base.id ? base : baseSepolia,
      transport: http(rpcUrl, { retryCount: 3, retryDelay: 400, timeout: 15_000 }),
      batch: { multicall: true },
    }) as PublicClient;
    clients.set(rpcUrl, client);
  }
  return client;
}

export interface Holdings {
  account: Address;
  /** USDC waiting in the account, 6 decimals. Normally zero. */
  usdc: bigint;
  /** By symbol, in the token's own decimals. */
  assets: Record<string, bigint>;
}

export async function remoteHoldings(net: RemoteNetwork, stellarAddress: string, client: PublicClient = baseClient(net)): Promise<Holdings | null> {
  const account = remoteAccount(net, stellarAddress);
  if (!account) return null;
  const read = (address: Address) => client.readContract({ address, abi: erc20Abi, functionName: "balanceOf", args: [account] });
  const [usdc, ...balances] = await Promise.all([read(net.base.usdc), ...net.assets.map((a) => read(a.token))]);
  return { account, usdc: usdc!, assets: Object.fromEntries(net.assets.map((a, i) => [a.symbol, balances[i]!])) };
}
