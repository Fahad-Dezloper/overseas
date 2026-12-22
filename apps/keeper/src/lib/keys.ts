/**
 * Testnet signing keys, read at runtime from the stellar CLI keystore (`stellar keys show <name>`),
 * or from an environment variable override. Secrets are never written to disk by this code.
 */
import { execFileSync } from "node:child_process";
import { Keypair } from "@stellar/stellar-sdk";

export function loadKeypair(identity: string, envVar?: string): Keypair {
  const fromEnv = envVar ? process.env[envVar] : undefined;
  if (fromEnv) return Keypair.fromSecret(fromEnv.trim());
  try {
    const secret = execFileSync("stellar", ["keys", "show", identity], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return Keypair.fromSecret(secret.trim());
  } catch {
    throw new Error(`no key for "${identity}": run scripts/deploy-testnet.sh (creates it in the stellar CLI keystore)${envVar ? ` or set ${envVar}` : ""}`);
  }
}
