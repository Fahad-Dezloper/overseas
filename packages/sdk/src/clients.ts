/** Factories for the generated, typed contract clients. */
import { contract } from "@stellar/stellar-sdk";
import { FEE_BID } from "./constants.js";
import { Client as AdapterClient } from "./generated/oracle_adapter/index.js";
import { Client as OracleClient } from "./generated/test_oracle/index.js";
import { Client as GatewayClient } from "./generated/gateway/index.js";
import { Client as RouterClient } from "./generated/swap_router/index.js";

export interface Network {
  rpcUrl: string;
  passphrase: string;
}

type Signing = Pick<contract.ClientOptions, "publicKey" | "signTransaction" | "signAuthEntry">;

function options(net: Network, contractId: string, signing: Signing = {}): contract.ClientOptions & contract.MethodOptions {
  return { contractId, rpcUrl: net.rpcUrl, networkPassphrase: net.passphrase, fee: FEE_BID, ...signing };
}

export function adapterClient(net: Network, contractId: string, signing?: Signing): AdapterClient {
  return new AdapterClient(options(net, contractId, signing));
}

/** Any SEP-40 oracle with Reflector's interface: our test oracle or Reflector itself (read-only). */
export function oracleClient(net: Network, contractId: string, signing?: Signing): OracleClient {
  return new OracleClient(options(net, contractId, signing));
}

export function routerClient(net: Network, contractId: string, signing?: Signing): RouterClient {
  return new RouterClient(options(net, contractId, signing));
}

export function gatewayClient(net: Network, contractId: string, signing?: Signing): GatewayClient {
  return new GatewayClient(options(net, contractId, signing));
}

interface TokenMethods {
  balance(args: { id: string }): Promise<contract.AssembledTransaction<bigint>>;
}

/** SEP-41 token client (the SDK detects a Stellar Asset Contract and uses its built-in spec). */
export async function tokenClient(net: Network, contractId: string): Promise<contract.Client & TokenMethods> {
  return contract.Client.from<TokenMethods>(options(net, contractId));
}
