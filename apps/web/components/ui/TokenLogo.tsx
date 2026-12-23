import type { Asset } from "@/lib/assets";

/** Asset logo with a small badge for the network it sits on. */
export function TokenLogo({ asset, size = 32, badge = true }: { asset: Asset; size?: number; badge?: boolean }) {
  const chain = asset.route === "base" ? "Base" : "Stellar";
  return (
    <span className="token-logo" style={{ width: size, height: size }}>
      {/* Local 128 px files: the image optimiser would add a server round trip for nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset.logo} alt="" width={size} height={size} />
      {badge && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={`token-badge${asset.route === "base" ? " square" : ""}`} src={asset.route === "base" ? "/networks/base.png" : "/networks/stellar.png"} alt={`on ${chain}`} title={`On ${chain}`} />
      )}
    </span>
  );
}
