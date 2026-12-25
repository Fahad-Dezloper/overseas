"use client";
import { realAsset, type Asset } from "@/lib/assets";
import { explorer } from "@/lib/config";
import { fmtUsd } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { External } from "../ui/icons";

/** Where the asset lives and what someone should know before holding it. Wording follows docs/SPOT-DESIGN.md. */
const chartSource = (a: Asset) => (a.kraken ? `Kraken ${a.kraken}` : a.route === "base" ? "The pool on Base" : "Trades on Stellar");

export function AboutCard({ asset }: { asset: Asset }) {
  const net = useNetwork();
  const base = asset.route === "base";
  const href = base ? explorer.baseToken(net.id, asset.base!.address) : explorer.asset(net.id, asset.stellar!.code, asset.stellar!.issuer!);
  return (
    <section className="about" aria-labelledby="about-asset">
      <div className="row between">
        <h2 id="about-asset">About {asset.code}</h2>
        <a className="link" href={href} target="_blank" rel="noreferrer">
          Explorer <External size={11} />
        </a>
      </div>
      <dl>
        <dt>Sits on</dt>
        <dd>{base ? "Base" : asset.base ? "Stellar or Base" : "Stellar"}</dd>
        <dt>Largest order</dt>
        <dd className="num">{asset.limitUsdc ? fmtUsd(asset.limitUsdc, 0) : "No limit"}</dd>
        <dt>Price chart from</dt>
        <dd>{chartSource(realAsset(asset))}</dd>
      </dl>
      {base ? (
        <details className="facts">
          <summary>How {asset.code} works</summary>
          <ul>
            <li>
              <strong>Where it sits.</strong> {asset.code} is held on Base, in an account that only your Stellar wallet controls. You pay from Stellar and sign once. When you sell, the money comes back to your Stellar wallet as USDC.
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
      ) : (
        <p className="help">
          {asset.base
            ? `Each order goes to the chain with the better price. Bought on Stellar, ${asset.code} sits in your Stellar wallet. Bought on Base, it sits there in an account that only your Stellar wallet controls.`
            : "Held in your own Stellar wallet. The swap settles in one Stellar transaction."}
        </p>
      )}
    </section>
  );
}
