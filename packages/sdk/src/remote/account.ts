/** A user's account on Base. Its address depends only on their Stellar address. */
import { StrKey } from "@stellar/stellar-sdk";
import { type Address, concatHex, getCreate2Address, type Hex, isHex, keccak256, toHex } from "viem";
import type { RemoteNetwork } from "./network.js";

/** The 32-byte key behind a "G..." or "C..." address. */
export function ownerKey(stellarAddress: string): Hex {
  if (StrKey.isValidEd25519PublicKey(stellarAddress)) return toHex(StrKey.decodeEd25519PublicKey(stellarAddress));
  if (StrKey.isValidContract(stellarAddress)) return toHex(StrKey.decodeContract(stellarAddress));
  throw new Error("Not a Stellar address");
}

/** Same calculation as OrbitRouter.accountOf and the gateway's remote_account. */
export function accountAddress(owner: Hex, router: Address, implementation: Address): Address {
  const code = concatHex(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", implementation, "0x5af43d82803e903d91602b57fd5bf3"]);
  return getCreate2Address({ from: router, salt: owner, bytecodeHash: keccak256(code) });
}

/** Takes a Stellar address or its 32-byte key. Null until the route is deployed on this network. */
export function remoteAccount(net: RemoteNetwork, owner: string): Address | null {
  const { router, accountImplementation } = net.base;
  return router && accountImplementation ? accountAddress(isHex(owner) ? owner : ownerKey(owner), router, accountImplementation) : null;
}
