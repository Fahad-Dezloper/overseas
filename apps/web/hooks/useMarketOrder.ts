"use client";
/** Everything a market order needs, shared by the Swap card and the Spot ticket. */
import { useEffect, useRef, useState } from "react";
import { useConnect } from "@/components/wallet/useConnect";
import { routesOf, USDC, type Asset } from "@/lib/assets";
import { friendlyError } from "@/lib/chain/errors";
import { executeRouter } from "@/lib/chain/router";
import { executePath } from "@/lib/chain/stellar";
import { assertSame } from "@/lib/chain/tx";
import { isWrongNetwork, refreshNetwork, signTx } from "@/lib/chain/wallet";
import { ordersEnabled } from "@/lib/config";
import { fmtAmount } from "@/lib/format";
import { balanceOf } from "@/lib/horizon";
import { setNetwork, useNetwork } from "@/lib/network";
import { remote, RemoteUnavailableError, type RemoteHolding, type RemoteOrder } from "@/lib/remote";
import { useSlippage } from "@/lib/settings";
import { compareRoutes } from "@/lib/trade/best";
import { getQuotes, type Quote, type RouteOption } from "@/lib/trade/quote";
import { impactPct, orderProblem, walletProblem, type Problem, type Side } from "@/lib/trade/rules";
import { toast, updateToast } from "@/lib/toast";
import { useDebounced } from "./useDebounced";
import { useMarkets, useReferences } from "./useMarkets";
import { useNow } from "./useNow";
import { revalidate, useQuery } from "./useQuery";
import { useAccount, useWallet } from "./useWallet";

const QUOTE_REFRESH_MS = 15_000;
/** Older than this and the button waits for a fresh price. */
const QUOTE_MAX_AGE_S = 45;

export interface Cta {
  label: string;
  onClick?: () => void;
  busy?: boolean;
  tone?: "accent" | "soft";
}

export interface OrderOutcome {
  ok: boolean;
  text: string;
  href?: string;
}

export function useRemoteHoldings(address?: string) {
  const { id } = useNetwork();
  const ready = remote.availability(id).ready;
  return useQuery<RemoteHolding[]>(ready && address ? `remote:holdings:${id}:${address}` : null, () => remote.holdings(id, address!), { refreshMs: 20_000 });
}

export function useMarketOrder({ asset, side, amount, onDone }: { asset: Asset; side: Side; amount: string; onDone?: () => void }) {
  const net = useNetwork();
  const n = net.id;
  const w = useWallet();
  const connect = useConnect();
  const account = useAccount(w.address);
  const holdings = useRemoteHoldings(w.address);
  const slippageBps = useSlippage();
  const { stats } = useMarkets();
  const references = useReferences();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<OrderOutcome | null>(null);
  const [tracking, setTracking] = useState<RemoteOrder | null>(null);
  /** The asset the user agreed to trade without a price check. Agreement does not carry over. */
  const [consent, setConsent] = useState<string | null>(null);

  const clean = amount.replace(/\.$/, "");
  const settledAmount = useDebounced(clean, 350);
  const settled = clean === settledAmount;
  const valid = Number(settledAmount) > 0;
  const available = remote.availability(n);
  const closed = asset.route === "base" && !available.ready;
  // Real prices are shown even while orders are closed, when the route can quote.
  const key = valid ? `quote:${n}:${asset.id}:${side}:${settledAmount}:${slippageBps}:${asset.base ? (w.address ?? "") : ""}` : null;
  const q = useQuery<RouteOption[]>(key, () => getQuotes({ network: n, asset, side, amount: settledAmount, slippageBps, address: w.address }), { refreshMs: QUOTE_REFRESH_MS });

  const cannotQuote = q.error instanceof RemoteUnavailableError;
  // The token being sold can sit on either chain, and only what is there can be sold there.
  const onStellar = asset.route === "stellar" && account.data ? Number(balanceOf(account.data, asset)?.available ?? 0) : undefined;
  const onBase = asset.base && holdings.data ? Number(holdings.data.find((h) => h.assetId === asset.id)?.amount ?? 0) : undefined;
  const compared =
    settled && !q.error && q.data
      ? compareRoutes(q.data, { side, amountIn: Number(settledAmount), held: { stellar: onStellar, base: onBase }, open: ordersEnabled(n) && !available.ready ? ["stellar"] : ["stellar", "base"], test: asset.test, stellarLimit: asset.limitUsdc })
      : [];
  const quote = compared[0]?.quote ?? undefined;
  /** The asset on the chain that won, or on the one where the user holds more of it. */
  const home = side === "sell" && routesOf(asset).length > 1 && (onBase ?? 0) > (onStellar ?? 0) ? "base" : asset.route;
  const route = quote?.route ?? home;
  // The listed limit is for the asset's home. On Base the quote brings its own.
  const routed: Asset = { ...asset, route, limitUsdc: route === asset.route ? asset.limitUsdc : undefined };
  const loading = Number(clean) > 0 && (!settled || q.loading);
  const noRoute = settled && valid && !!q.data && !quote && !q.loading && !q.error;
  const price = stats[asset.id]?.price ?? null;
  const amountIn = Number(clean || NaN);
  const usd = side === "buy" ? amountIn : quote ? quote.received : price === null ? null : amountIn * price;
  // Test pools keep the price they were opened with, so comparing them with the real market says nothing.
  const reference = asset.test ? undefined : references.data?.[asset.id];
  const offReference = quote && reference ? impactPct(side, quote.amountIn, quote.received, reference.price) : null;
  const problem: Problem | null = orderProblem({ asset: routed, side, amountIn, usd: Number.isFinite(usd) ? usd : null, impact: quote?.impact ?? null, offReference, maxUsdc: quote?.maxUsdc });

  // What the user pays with, and what is left of it.
  const pay = side === "buy" ? USDC[n] : routed;
  const payLine = balanceOf(account.data, pay);
  const balance = pay.route === "base" ? (holdings.data?.find((h) => h.assetId === pay.id)?.amount ?? (holdings.data ? "0" : undefined)) : account.data ? (payLine?.available ?? "0") : undefined;
  const receive = side === "buy" ? routed : USDC[n];
  const canReceive = receive.route === "base" || !!balanceOf(account.data, receive);
  const xlm = Number(account.data?.balances.find((b) => !b.issuer)?.available ?? 0);
  const issue = account.data && balance !== undefined ? walletProblem({ exists: account.data.exists, available: Number(balance), spendableXlm: xlm, canReceive }, amountIn || 0) : null;
  const wrongNetwork = isWrongNetwork(w, n);
  const agreed = consent === `${n}:${asset.id}`;
  const age = q.updatedAt && now ? now - q.updatedAt / 1000 : 0;
  const stale = !!quote && (age > QUOTE_MAX_AGE_S || (!!quote.expiresAt && now >= quote.expiresAt));

  // An old result must not sit under a different order.
  const identity = `${n}:${asset.id}:${side}:${w.address ?? ""}`;
  const last = useRef(identity);
  useEffect(() => {
    if (last.current === identity) return;
    last.current = identity;
    setOutcome(null);
    setTracking(null);
  }, [identity]);

  async function submitRemote(rq: Extract<Quote, { kind: "remote" }>["remote"]) {
    const id = toast({ kind: "pending", title: `${side === "buy" ? "Buy" : "Sell"} ${asset.code}`, body: "Preparing…" });
    try {
      const { xdr } = await remote.buildOrder(rq, w.address!);
      updateToast(id, { body: "Confirm in your wallet…" });
      const signed = await signTx(n, xdr, w.address!);
      assertSame(n, xdr, signed);
      updateToast(id, { body: "Sending…" });
      setTracking(await remote.submitOrder(rq, signed));
      updateToast(id, { kind: "info", body: "Order sent. You can follow it here or in Portfolio." });
      onDone?.();
    } catch (e) {
      const text = friendlyError(e);
      updateToast(id, { kind: "error", body: text });
      setOutcome({ ok: false, text });
    }
  }

  async function submit() {
    if (!quote || busy) return;
    setBusy(true);
    setOutcome(null);
    setTracking(null);
    try {
      if (quote.kind === "remote") await submitRemote(quote.remote);
      else {
        const r = quote.kind === "router" ? await executeRouter(quote.router, quote.unchecked && agreed) : await executePath(quote.order);
        setOutcome(r.ok ? { ok: true, text: `Order complete. About ${fmtAmount(quote.received)} ${receive.code} is now in your wallet.`, href: r.href } : { ok: false, text: r.error });
        if (r.ok) onDone?.();
      }
    } finally {
      setBusy(false);
      for (const k of [`account:${n}`, `history:${n}`, `quote:${n}`, `remote:`, `offers:${n}`]) revalidate(k);
    }
  }

  const cta = ((): Cta => {
    if (busy) return { label: "Waiting for your wallet…", busy: true };
    if (n === "testnet" && closed) return { label: "Not open yet" };
    if (!ordersEnabled(n) || closed) return { label: "Try it on testnet", tone: "soft", onClick: () => setNetwork("testnet") };
    if (w.status !== "connected") return { label: w.status === "connecting" ? "Connecting…" : "Connect wallet", busy: w.status === "connecting", onClick: () => void connect() };
    if (wrongNetwork) return { label: "Check my wallet network again", tone: "soft", onClick: () => void refreshNetwork() };
    if (account.error && !account.data) return { label: "Load my balance again", tone: "soft", onClick: () => void account.refetch() };
    if (issue === "unfunded") return { label: "Your account needs XLM first" };
    if (!(amountIn > 0)) return { label: "Enter an amount" };
    if (issue === "balance") return { label: `Not enough ${pay.code}` };
    if (issue === "no-xlm") return { label: "Not enough XLM for fees" };
    if (problem?.level === "block") return { label: "Change the amount" };
    if (loading) return { label: "Getting the price…", busy: true };
    if (q.error) return { label: "Get a new price", tone: "soft", onClick: () => void q.refetch() };
    if (!quote) return { label: "No price for this amount" };
    if (stale) return { label: "Refresh the price", tone: "soft", onClick: () => void q.refetch() };
    if (quote.unchecked && !agreed) return { label: "Confirm the note above" };
    return { label: `${side === "buy" ? "Buy" : "Sell"} ${asset.code}`, onClick: () => void submit() };
  })();

  return {
    network: net,
    quote,
    compared,
    loading,
    error: settled && !cannotQuote ? q.error : undefined,
    refetch: q.refetch,
    noRoute,
    problem,
    offReference,
    issue,
    wrongNetwork,
    closed: closed ? (available.reason ?? "This asset is not available yet.") : null,
    balance,
    pay,
    receive,
    price,
    usd,
    cta,
    outcome,
    tracking,
    setTracking,
    agreed,
    setAgreed: (v: boolean) => setConsent(v ? `${n}:${asset.id}` : null),
  };
}

export type MarketOrder = ReturnType<typeof useMarketOrder>;
