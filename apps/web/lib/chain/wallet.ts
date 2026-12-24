/**
 * Wallet connection through Stellar Wallets Kit (Varial, xBull, Albedo, LOBSTR, Hana, Rabet).
 * The kit touches localStorage at import time, so it is loaded lazily in the browser only.
 */
import { NETWORKS, ordersEnabled, type NetworkId } from "../config";
import { network } from "../network";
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

const THEME = {
  background: "#171717",
  "background-secondary": "#262626",
  "foreground-strong": "#fafafa",
  foreground: "#fafafa",
  "foreground-secondary": "#a3a3a3",
  primary: "#fafafa",
  "primary-foreground": "#0a0a0a",
  transparent: "rgba(0,0,0,0)",
  lighter: "#262626",
  light: "#333333",
  "light-gray": "#404040",
  gray: "#929292",
  danger: "#f87171",
  border: "#262626",
  shadow: "0 16px 48px rgba(0,0,0,.5)",
  "border-radius": "16px",
  "font-family": "var(--font-inter), Inter, ui-sans-serif, system-ui, sans-serif",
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
        network: network.get() === "mainnet" ? Networks.PUBLIC : Networks.TESTNET,
        theme: THEME,
        authModal: { showInstallLabel: true, hideUnsupportedWallets: false },
      });
      network.subscribe(() => StellarWalletsKit.setNetwork(network.get() === "mainnet" ? Networks.PUBLIC : Networks.TESTNET));
      return StellarWalletsKit;
    })();
    // A failed download (offline) must not block the next attempt.
    kitPromise.catch(() => (kitPromise = undefined));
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

/** True when the wallet reports a network other than the one chosen in the app. */
export const isWrongNetwork = (w: WalletState, n: NetworkId) => w.status === "connected" && !!w.networkPassphrase && w.networkPassphrase !== NETWORKS[n].passphrase;

/** Longer than any order stays valid, so a signature that comes later is never used. */
const ANSWER_WITHIN_MS = 5 * 60_000;

/** A closed or crashed wallet window may never answer, and must not block the app for good. */
export function answered<T>(ask: Promise<T>, ms = ANSWER_WITHIN_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const silence = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Your wallet did not answer, so nothing was sent. Open it and try again.")), ms);
  });
  return Promise.race([ask, silence]).finally(() => clearTimeout(timer));
}

/** Last gate before a signature: real-money transactions need the build flag. */
function guard(n: NetworkId): void {
  if (!ordersEnabled(n)) throw new Error("Mainnet orders are switched off in this version. Switch to Testnet to trade.");
}

export async function signTx(n: NetworkId, xdr: string, address: string): Promise<string> {
  guard(n);
  const kit = await loadKit();
  const { signedTxXdr } = await answered(kit.signTransaction(xdr, { networkPassphrase: NETWORKS[n].passphrase, address }));
  return signedTxXdr;
}

export async function signAuth(n: NetworkId, entry: string, address: string): Promise<string> {
  guard(n);
  const kit = await loadKit();
  const { signedAuthEntry } = await answered(kit.signAuthEntry(entry, { networkPassphrase: NETWORKS[n].passphrase, address }));
  return signedAuthEntry;
}
