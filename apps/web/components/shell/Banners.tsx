"use client";
import { useOnline } from "@/hooks/useOnline";
import { useWallet } from "@/hooks/useWallet";
import { isWrongNetwork, refreshNetwork } from "@/lib/chain/wallet";
import { useNetwork } from "@/lib/network";
import { Warning } from "../ui/icons";

/** Problems that affect the whole app. */
export function Banners() {
  const w = useWallet();
  const net = useNetwork();
  const online = useOnline();
  return (
    <>
      {!online && (
        <div className="banner" role="alert">
          <Warning size={16} /> <span>You are offline. Prices on screen are not live.</span>
        </div>
      )}
      {isWrongNetwork(w, net.id) && (
        <div className="banner" role="alert">
          <Warning size={16} />
          <span>
            Your wallet is on another network. Switch it to <strong>{net.label}</strong> in the wallet, or change the network here.
          </span>
          <button className="btn sm" onClick={() => void refreshNetwork()}>
            Check again
          </button>
        </div>
      )}
    </>
  );
}
