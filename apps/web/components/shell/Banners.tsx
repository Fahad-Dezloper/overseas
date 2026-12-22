"use client";
import { usePathname } from "next/navigation";
import { useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { api, type ApiHealthStatus } from "@/lib/api";
import { isWrongNetwork, refreshNetwork } from "@/lib/chain/wallet";
import { API_URL, DATA_SOURCE } from "@/lib/config";

export function Banners() {
  const w = useWallet();
  const pro = usePathname().startsWith("/pro"); // reads Hyperliquid directly, without the API or a wallet
  const health = useQuery<ApiHealthStatus>("health", () => api.health(), { refreshMs: 30_000 });
  return (
    <>
      {!pro && DATA_SOURCE === "live" && health.error && (
        <div className="banner" role="alert">
          The OrbitFX API at <code>{API_URL}</code> is not responding, so prices and positions can&apos;t load. Start it with <code>pnpm --filter @orbitfx/api dev</code>, or
          run the terminal on demo data with <code>NEXT_PUBLIC_DATA_SOURCE=mock</code>.
        </div>
      )}
      {!pro && isWrongNetwork(w) && (
        <div className="banner" role="alert">
          Your wallet is on a different network. OrbitFX runs on <strong>Stellar testnet</strong>: switch the network in your wallet (in Varial: Settings → Network → Testnet), then{" "}
          <button className="btn sm" onClick={() => void refreshNetwork()}>
            Check again
          </button>
        </div>
      )}
    </>
  );
}
