/** Wallet, network and contract errors turned into sentences a person can act on. */
import { contractErrorCode, ContractCallError, errorName } from "@overseas/sdk";

const CONTRACT: Record<string, string> = {
  RouterPaused: "Swaps are paused right now. Nothing was swapped.",
  RouterExpired: "The quote expired before it was signed. Try again.",
  RouterBelowMinimum: "The price moved and you would have received less than your minimum. Nothing was swapped.",
  RouterBelowOracle: "The price is too far below the market price, so the swap was refused. Try a smaller amount.",
  RouterOracleUnavailable: "There is no fresh market price to check this swap against. Try again later.",
  RouterTokenNotListed: "This asset cannot be swapped here.",
  BuysPaused: "Buying on Base is paused right now. You can still sell what you hold.",
  Expired: "The quote expired before it was signed. Try again.",
  AssetNotListed: "This asset cannot be bought right now. You can still sell what you hold.",
  PoolNotListed: "The market for this asset changed. Get a new price and try again.",
  AboveLimit: "This is above the largest order for this asset. Try a smaller amount.",
  RelayFeeTooHigh: "Moving the order to Base costs too much right now. Try again later.",
};

/** Codes Stellar returns for a transaction that did not go through. The most specific one wins. */
const STELLAR: [string, string][] = [
  ["op_under_dest_min", "The price moved and you would have received less than your minimum. Nothing was swapped."],
  ["op_too_few_offers", "There are not enough orders in the market for this amount. Nothing was swapped."],
  ["op_underfunded", "Your balance is too low for this amount."],
  ["op_low_reserve", "Your account needs a little more XLM. Stellar locks 0.5 XLM for each new asset or open order."],
  ["op_no_trust", "Your account cannot hold this asset yet. Add it to your wallet and try again."],
  ["op_not_authorized", "The issuer has not approved your account to hold this asset."],
  ["op_src_not_authorized", "The issuer has frozen this asset in your account."],
  ["op_line_full", "Your account has reached its own limit for this asset."],
  ["op_cross_self", "This order would trade against one of your own open orders. Cancel that one first."],
  ["op_offer_not_found", "This order is no longer open. It was filled or cancelled."],
  ["tx_too_late", "The signature took too long and the order expired. Nothing was sent."],
  ["tx_insufficient_fee", "The network is busy. Try again in a moment."],
  ["tx_insufficient_balance", "You need a little more XLM to pay the network fee."],
  ["tx_bad_seq", "Another transaction from your account went first. Try again."],
  ["tx_bad_auth", "The wallet signed for a different network or account. Check the network in your wallet."],
];

export const REJECTED = "You declined the request in your wallet. Nothing was sent.";

export function friendlyError(e: unknown): string {
  const code = e instanceof ContractCallError ? e.code : contractErrorCode(e);
  if (code !== undefined && code >= 0) return CONTRACT[errorName(code)] ?? `The contract refused this order (code ${code}). No money moved.`;

  const codes = (e as { response?: { data?: { extras?: { result_codes?: unknown } } } } | null)?.response?.data?.extras?.result_codes;
  const text = codes ? JSON.stringify(codes) : e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  for (const [key, message] of STELLAR) if (text.includes(key)) return message;

  if (typeof navigator !== "undefined" && !navigator.onLine) return "You are offline. Check your connection and try again.";
  if (/reject|declin|denied|cancel|closed the modal|user closed/i.test(text)) return REJECTED;
  if (/trustline/i.test(text)) return "Your account cannot hold this asset yet. Finish the account setup first.";
  if (/insufficient|not sufficient|underfunded/i.test(text)) return "Your balance is too low for this amount plus fees.";
  if (/account not found|not found.*account|status code 404/i.test(text)) return "This account does not exist on the selected network yet. It needs some XLM first.";
  if (/failed to fetch|network error|timeout|timed out|load failed/i.test(text)) return "Stellar could not be reached. Check your connection and try again.";
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}
