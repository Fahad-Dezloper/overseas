/** Contract and wallet errors turned into sentences a trader can act on. */
import { contractErrorCode, ContractCallError, errorName } from "@orbitfx/sdk";

const MESSAGES: Record<string, string> = {
  // oracle adapter (1-9)
  UnknownMarket: "This market is not listed.",
  NoPrice: "No oracle price yet for this market. Try again after the next round.",
  Stale: "The oracle price is stale, so trading is paused for this market until a fresh round lands.",
  Deviation: "Oracle feeds disagree by more than the safety limit. Trading resumes when they converge.",
  MarketClosed: "Market closed. FX and gold trade Sunday 21:00 to Friday 21:00 UTC.",
  NotYet: "The next oracle round has not been published yet.",
  FutureTimestamp: "Oracle round has a future timestamp and was rejected.",
  // exchange (100+)
  InvalidAmount: "Enter a positive amount.",
  Paused: "The exchange is paused by the admin. Closing and withdrawals still work.",
  NoPendingWithdrawal: "You have no pending withdrawal.",
  CooldownActive: "Your withdrawal is still in its cooldown period.",
  InsufficientShares: "You don't have that many vault shares.",
  InsufficientLiquidity: "The vault can't back this right now: free liquidity is reserved for open positions' maximum payouts.",
  VaultInsolvent: "Vault safety check failed.",
  MarketDisabled: "New positions are disabled for this market. Closing still works.",
  OrderNotFound: "Order not found. It may already have been filled or refunded.",
  PositionNotFound: "Position not found. It may already be closed.",
  LeverageTooHigh: "Leverage above the market maximum (the open fee is taken from collateral first).",
  CollateralTooLow: "Collateral is below the market minimum after the open fee.",
  OpenInterestCap: "This side of the market is at its open-interest cap.",
  NotExpired: "Too early: this request can be cancelled once it has expired.",
  StillExecutable: "The order can still be filled. You can cancel it once it expires.",
  CloseAlreadyRequested: "A close is already pending for this position.",
  NoCloseRequested: "No close request is pending for this position.",
  NotLiquidatable: "Position is healthy, so it can't be liquidated.",
  // swap router (900+)
  RouterPaused: "Swaps are paused by the admin.",
  RouterExpired: "The quote expired before it was signed. Try again.",
  RouterBelowMinimum: "The price moved and you would receive less than your minimum. Nothing was swapped.",
  RouterBelowOracle: "This swap would settle too far below the oracle price, so the contract refused it. Try a smaller amount.",
  RouterOracleUnavailable: "There is no fresh oracle price to check this swap against.",
  RouterTokenNotListed: "This token is not listed on the router.",
  NotTriggered: "Take-profit / stop-loss not triggered at the latest round.",
};

export function friendlyError(e: unknown): string {
  let code: number | undefined;
  if (e instanceof ContractCallError) code = e.code;
  else code = contractErrorCode(e);
  if (code !== undefined && code >= 0) {
    const name = errorName(code);
    return MESSAGES[name] ?? `Contract error ${name} (#${code}).`;
  }
  const text = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  if (/reject|declin|denied|cancel/i.test(text)) return "Request rejected in the wallet.";
  if (/trustline entry is missing|trustline/i.test(text)) return "Your account has no test-USDC trustline yet. Use “Set up account” first.";
  if (/insufficient|balance is not sufficient|underfunded/i.test(text)) return "Insufficient balance for this amount plus fees.";
  if (/account not found|Account not found|404/i.test(text)) return "Account not found on testnet. Fund it with test XLM first.";
  if (/op_too_few_offers|path/i.test(text) && /offer|path/i.test(text)) return "No route fills at that size and minimum. Nothing was spent except the network fee if submitted.";
  if (/unreachable/i.test(text)) return text;
  return text.length > 220 ? text.slice(0, 220) + "…" : text;
}
