/** Assets the arbitrage scanner routes through. Mainnet issuers verified by home domain on Horizon. */
import { Asset } from "@stellar/stellar-sdk";

export interface NamedAsset {
  code: string;
  asset: Asset;
  /** Who issues it (for display). */
  issuer: string;
}

const credit = (code: string, issuer: string, by: string): NamedAsset => ({ code, asset: new Asset(code, issuer), issuer: by });

export const MAINNET_USDC = credit("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", "circle.com");

/** Intermediate assets for USDC → X → … → USDC loops on mainnet. */
export const MAINNET_PIVOTS: NamedAsset[] = [
  { code: "XLM", asset: Asset.native(), issuer: "native" },
  credit("EURC", "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2", "circle.com"),
  credit("PYUSD", "GDQE7IXJ4HUHV6RQHIUPRJSEZE4DRS5WY577O2FY6YQ5LVWZ7JZTU2V5", "paxos.com"),
  credit("CETES", "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC", "etherfuse.com"),
  credit("USTRY", "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC", "etherfuse.com"),
  credit("ARS", "GCYE7C77EB5AWAA25R5XMWNI2EDOKTTFTTPZKM2SR5DI4B4WFD52DARS", "anclap.com"),
  credit("GOLD", "GBC5ZGK6MQU3XG5Y72SXPA7P5R5NHYT2475SNEJB2U3EQ6J56QLVGOLD", "mintx.co"),
  credit("AQUA", "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA", "aqua.network"),
];

export const assetCode = (a: Asset): string => (a.isNative() ? "XLM" : a.getCode());
