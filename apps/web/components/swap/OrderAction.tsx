"use client";
import type { MarketOrder } from "@/hooks/useMarketOrder";
import type { Asset } from "@/lib/assets";
import { ordersEnabled } from "@/lib/config";
import type { Side } from "@/lib/trade/rules";
import { External } from "../ui/icons";
import { Note } from "../ui/Feedback";
import { AccountSetup } from "../wallet/AccountSetup";
import { OrderProgress } from "./OrderProgress";

/** Messages, the main button and the result of a market order. */
export function OrderAction({ order, asset, side }: { order: MarketOrder; asset: Asset; side: Side }) {
  const { cta, quote, problem, outcome } = order;
  const n = order.network.id;
  const off = !ordersEnabled(n);
  return (
    <div className="stack">
      {order.closed && <Note>{order.closed}</Note>}
      {problem && <Note tone={problem.level === "block" ? "bad" : "warn"}>{problem.text}</Note>}
      {order.error && <Note tone="bad">{order.error.message}</Note>}
      {order.noRoute && <Note tone="warn">Nobody can fill this amount right now. Try a smaller one.</Note>}
      {order.issue === "no-xlm" && <Note tone="warn">Stellar needs a little XLM for fees, and locks 0.5 XLM for each new asset you hold. Add about 1 XLM to your wallet.</Note>}
      {order.issue === "unfunded" && n === "mainnet" && <Note tone="warn">This wallet has not been used on Stellar yet. Send it at least 3 XLM to open the account.</Note>}
      {quote?.unchecked && !off && (
        <label className="note warn check">
          <input type="checkbox" checked={order.agreed} onChange={(e) => order.setAgreed(e.target.checked)} />
          <span>There is no second price source to compare with right now. I accept the minimum shown above as my only protection.</span>
        </label>
      )}
      {order.tracking && <OrderProgress order={order.tracking} asset={asset} onChange={order.setTracking} />}
      <button className={`btn cta ${cta.tone === "soft" ? "soft" : "accent"}`} disabled={!cta.onClick || cta.busy} aria-busy={cta.busy} onClick={cta.onClick}>
        {cta.busy && <span className="spinner" />}
        {cta.label}
      </button>
      {off && !order.closed && <p className="help center">Live mainnet prices. Real orders are switched off in this version.</p>}
      {outcome && (
        <Note tone={outcome.ok ? "good" : "bad"}>
          {outcome.text}
          {outcome.href && (
            <>
              {" "}
              <a className="link" href={outcome.href} target="_blank" rel="noreferrer">
                View transaction <External size={11} />
              </a>
            </>
          )}
        </Note>
      )}
      <AccountSetup compact />
      {asset.route === "base" && <BaseFacts asset={asset} side={side} />}
    </div>
  );
}

/** What someone should know before holding an asset on Base. Wording follows docs/SPOT-DESIGN.md. */
function BaseFacts({ asset, side }: { asset: Asset; side: Side }) {
  return (
    <details className="facts">
      <summary>How {asset.code} works</summary>
      <ul>
        <li>
          <strong>Where it sits.</strong> {asset.code} is held on Base, in an account that only your Stellar wallet controls. {side === "buy" ? "You pay from Stellar and sign once." : "The money comes back to your Stellar wallet as USDC."}
        </li>
        <li>
          <strong>If the swap fails,</strong> your USDC returns to Stellar, less the network cost.
        </li>
        <li>
          <strong>Who you rely on.</strong> Circle confirms every order. If Circle&apos;s system were broken or paused, funds on Base could be lost or stuck. The issuer of {asset.code} can freeze its token.
        </li>
        <li>
          <strong>Keep your Stellar key safe.</strong> Losing it means losing this account too.
        </li>
      </ul>
    </details>
  );
}
