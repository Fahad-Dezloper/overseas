/**
 * Wallet connection through Stellar Wallets Kit (Varial, xBull, Albedo, LOBSTR, Hana, Rabet).
 * The kit touches localStorage at import time, so it is loaded lazily in the browser only.
 */
import { NETWORK } from "../config";
import { createStore } from "../store";

export interface WalletState {
  status: "idle" | "connecting" | "connected";
  address?: string;
  walletId?: string;
  /** Passphrase the wallet reports; undefined when the wallet cannot tell us. */
  networkPassphrase?: string;
}

export const wallet = createStore<WalletState>({ status: "idle" });

type Kit = typeof import("@creit.tech/stellar-wallets-kit/sdk").StellarWalletsKit;
let kitPromise: Promise<Kit> | undefined;

const THEME_DARK = {
  background: "#101318",
  "background-secondary": "#151920",
  "foreground-strong": "#e7e9ec",
  foreground: "#c9ced6",
  "foreground-secondary": "#8a94a3",
  primary: "#e7e9ec",
  "primary-foreground": "#0a0c10",
  transparent: "rgba(0,0,0,0)",
  lighter: "#1a1f27",
  light: "#1e242d",
  "light-gray": "#2c3440",
  gray: "#6b7480",
  danger: "#f0474f",
  border: "#2c3440",
  shadow: "0 8px 28px rgba(0,0,0,.45)",
  "border-radius": "8px",
  "font-family": "Inter, ui-sans-serif, system-ui, sans-serif",
};

export function loadKit(): Promise<Kit> {
  if (!kitPromise) {
    kitPromise = (async () => {
      const [{ StellarWalletsKit }, { Networks }, varial, xbull, albedo, lobstr, hana, rabet] = await Promise.all([
        import("@creit.tech/stellar-wallets-kit/sdk"),
        import("@creit.tech/stellar-wallets-kit/types"),
        import("@creit.tech/stellar-wallets-kit/modules/varial"),
        import("@creit.tech/stellar-wallets-kit/modules/xbull"),
        import("@creit.tech/stellar-wallets-kit/modules/albedo"),
        import("@creit.tech/stellar-wallets-kit/modules/lobstr"),
        import("@creit.tech/stellar-wallets-kit/modules/hana"),
        import("@creit.tech/stellar-wallets-kit/modules/rabet"),
      ]);
      StellarWalletsKit.init({
        modules: [new varial.VarialModule(), new xbull.xBullModule(), new albedo.AlbedoModule(), new lobstr.LobstrModule(), new hana.HanaModule(), new rabet.RabetModule()],
        network: Networks.TESTNET,
        theme: THEME_DARK,
        authModal: { showInstallLabel: true, hideUnsupportedWallets: false },
      });
      return StellarWalletsKit;
    })();
  }
  return kitPromise;
}

async function readNetwork(kit: Kit): Promise<string | undefined> {
  try {
    return (await kit.getNetwork()).networkPassphrase || undefined;
  } catch {
    return undefined;
  }
}

/** Restore a previous session without prompting. */
export async function restoreWallet(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!localStorage.getItem("@StellarWalletsKit/activeAddress")) return;
  try {
    const kit = await loadKit();
    const { address } = await kit.getAddress();
    if (!address) return;
    wallet.set({ status: "connected", address, walletId: kit.selectedModule?.productId, networkPassphrase: await readNetwork(kit) });
  } catch {
    // no stored session
  }
}

export async function connectWallet(): Promise<void> {
  const prev = wallet.get();
  wallet.set({ ...prev, status: "connecting" });
  try {
    const kit = await loadKit();
    const { address } = await kit.authModal();
    wallet.set({ status: "connected", address, walletId: kit.selectedModule?.productId, networkPassphrase: await readNetwork(kit) });
  } catch (e) {
    wallet.set(prev.address ? prev : { status: "idle" });
    throw e;
  }
}

export async function disconnectWallet(): Promise<void> {
  try {
    const kit = await loadKit();
    await kit.disconnect();
  } finally {
    wallet.set({ status: "idle" });
  }
}

export async function refreshNetwork(): Promise<void> {
  const w = wallet.get();
  if (w.status !== "connected") return;
  const kit = await loadKit();
  wallet.set({ ...w, networkPassphrase: await readNetwork(kit) });
}

export const isWrongNetwork = (w: WalletState) => w.status === "connected" && !!w.networkPassphrase && w.networkPassphrase !== NETWORK.passphrase;

export async function signTx(xdr: string, address: string): Promise<string> {
  const kit = await loadKit();
  const { signedTxXdr } = await kit.signTransaction(xdr, { networkPassphrase: NETWORK.passphrase, address });
  return signedTxXdr;
}

export async function signAuth(entry: string, address: string): Promise<string> {
  const kit = await loadKit();
  const { signedAuthEntry } = await kit.signAuthEntry(entry, { networkPassphrase: NETWORK.passphrase, address });
  return signedAuthEntry;
}
