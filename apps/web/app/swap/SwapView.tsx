"use client";
/**
 * Swap between Stellar USDC and gold, currencies or Stellar assets.
 * Live prices: real mainnet quotes, ranked; nothing can be signed. Testnet: a real swap of demo
 * assets through the OrbitFX router contract.
 */
import { CHAIN_NAMES, INSTRUMENTS, instrumentOf, VENUE_NAMES, type RankedQuote, type Side, type SwapQuote } from "@orbitfx/sdk";
import { useEffect, useState } from "react";
import { Swap as SwapIcon } from "@/components/ui/icons";
import { AccountSetup } from "@/components/wallet/AccountSetup";
import { useConnect } from "@/components/wallet/WalletButton";
import { useNow } from "@/hooks/useNow";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { api } from "@/lib/api";
import { executeRouter, quoteRouter, type RouterQuote } from "@/lib/chain/router";
import { DEMO_ISSUER } from "@/lib/config";
import { DASH, fmtNum, fmtUsd } from "@/lib/format";

type Mode = "live" | "testnet";

/** Demo assets listed on the testnet router, by instrument. */
const TESTNET_ASSET: Record<string, string> = { XAU: "GOLD", EUR: "EURC", CETES: "CETES" };
/** Ask the user to refresh a quote older than this. */
const STALE_SECONDS = 60;

const routeKey = (r: RankedQuote) => `${r.venue}:${r.token.chain}:${r.token.symbol}`;
const amountDp = (n: number) => (n >= 1000 ? 2 : n >= 1 ? 4 : 6);
const fmtAmount = (n: number) => (Number.isFinite(n) ? fmtNum(n, amountDp(n)) : DASH);

function fmtEta(s: number | null): string {
  if (!s) return "time unknown";
  return s < 90 ? `about ${s} sec` : `about ${Math.round(s / 60)} min`;
}

/** Fetch only after typing pauses: every distinct amount costs one call per venue. */
function useDebounced<T>(value: T, ms: number): T {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function RouteRow({ r, best, fastest, selected, unit, onSelect }: { r: RankedQuote; best: boolean; fastest: boolean; selected: boolean; unit: string; onSelect: () => void }) {
  const cost = r.costBps === null ? null : r.costBps / 100;
  return (
    <button className="route-row" aria-pressed={selected} disabled={!!r.blocked} onClick={onSelect}>
      <span className="route-name">
        {VENUE_NAMES[r.venue]}
        {best && <span className="tag accent">Best price</span>}
        {fastest && <span className="tag">Fastest</span>}
      </span>
      <span className="num right" style={{ fontWeight: 600 }}>
        {fmtAmount(r.netOut)} {unit}
      </span>
      <span className="route-sub">
        {r.blocked ?? `${r.token.symbol} on ${CHAIN_NAMES[r.token.chain]} · ${fmtEta(r.etaSeconds)}${r.signatures > 1 ? ` · ${r.signatures} signatures` : ""}`}
      </span>
      <span className="route-sub num right">{cost === null ? "" : cost >= 0 ? `${fmtNum(cost)}% cost` : `${fmtNum(-cost)}% better than oracle`}</span>
    </button>
  );
}

function LiveDetails({ q, r, unit, base }: { q: SwapQuote; r: RankedQuote; unit: string; base: string }) {
  const rate = q.side === "buy" ? Number(q.amountIn) / r.netOut : r.netOut / Number(q.amountIn);
  return (
    <div style={{ padding: "4px 4px 0" }}>
      <div className="kv">
        <span>Price after fees</span>
        <span>
          {fmtNum(rate, rate < 10 ? 5 : 2)} USDC per {base}
        </span>
      </div>
      <div className="kv">
        <span>Oracle price (Reflector)</span>
        <span>{q.reference ? fmtUsd(q.reference.usd, q.reference.usd < 10 ? 5 : 2) : q.referenceOk ? "No independent feed" : <span className="warn">Unavailable</span>}</span>
      </div>
      <div className="kv">
        <span>Minimum received, before network fees</span>
        <span>
          {fmtAmount(Number(r.minOut))} {unit}
        </span>
      </div>
      <div className="kv">
        <span>Extra network fees</span>
        <span>{r.gasUsd < 0.01 ? "Under $0.01" : fmtUsd(r.gasUsd)}</span>
      </div>
      {r.via.length > 0 && (
        <div className="kv">
          <span>Through</span>
          <span>{r.via.join(" → ")}</span>
        </div>
      )}
    </div>
  );
}

const VENUE = { soroswap: "Soroswap", aquarius: "Aquarius" };

function TestnetDetails({ q, unit }: { q: RouterQuote; unit: string }) {
  return (
    <div style={{ padding: "4px 4px 0" }}>
      <div className="kv">
        <span>Route</span>
        <span>{q.legs.map((l) => `${Math.round((Number(l.amountIn) / 1e7 / q.amountIn) * 100)}% ${VENUE[l.venue]}`).join(" + ")}</span>
      </div>
      <div className="kv">
        <span>Minimum received, enforced by the contract</span>
        <span>
          {fmtAmount(q.minimum)} {unit}
        </span>
      </div>
      <div className="kv">
        <span>Oracle check</span>
        <span>{q.costPct === null ? <span className="warn">Not available</span> : q.costPct >= 0 ? `${fmtNum(q.costPct)}% below oracle` : `${fmtNum(-q.costPct)}% better than oracle`}</span>
      </div>
    </div>
  );
}

function LiveNotes({ q, r }: { q: SwapQuote; r: RankedQuote }) {
  const chain = CHAIN_NAMES[r.token.chain];
  return (
    <>
      {q.side === "buy" && r.token.chain !== "stellar" && (
        <div className="callout">
          This route delivers {r.token.symbol} to an address on {chain}, not to your Stellar wallet.
        </div>
      )}
      {r.needsEvmWallet && <div className="callout">This route also needs a wallet on {chain} with gas. A token approval there can add a signature.</div>}
      {!q.referenceOk && <div className="callout warn">The oracle could not be read, so these prices are not checked against an independent source.</div>}
    </>
  );
}

export function SwapView() {
  const w = useWallet();
  const acc = useAccount(w.address);
  const connect = useConnect();
  const now = useNow();
  const [mode, setMode] = useState<Mode>("live");
  const [side, setSide] = useState<Side>("buy");
  const [id, setId] = useState("XAU");
  const [amount, setAmount] = useState("1000");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Asset the user agreed to swap without an oracle check. Consent does not carry to another asset. */
  const [consent, setConsent] = useState<string | null>(null);

  const live = mode === "live";
  const buying = side === "buy";
  const instrument = instrumentOf(id)!;
  const demo = TESTNET_ASSET[id];
  const amt = useDebounced(amount, 600).replace(/\.$/, "");
  const settled = amount.replace(/\.$/, "") === amt;
  const valid = Number(amt) > 0;

  const lq = useQuery<SwapQuote>(live && valid ? `swap:${id}:${side}:${amt}` : null, () => api.swapQuote(id, side, amt));
  const tq = useQuery<RouterQuote | null>(!live && valid && demo ? `router:${demo}:${side}:${Number(amt)}` : null, () => quoteRouter(demo!, side, Number(amt)), { refreshMs: 30_000 });

  const quote = settled ? lq.data : undefined;
  const usable = quote?.routes.filter((r) => !r.blocked) ?? [];
  const route = usable.find((r) => routeKey(r) === picked) ?? usable[0];
  const timed = usable.filter((r) => r.etaSeconds);
  const fastest = timed.length > 1 ? timed.reduce((a, b) => (b.etaSeconds! < a.etaSeconds! ? b : a)) : undefined;
  const age = quote ? Math.max(0, Math.round(now - Date.parse(quote.quotedAt) / 1000)) : 0;
  const test = settled ? tq.data : undefined;
  const received = live ? route?.netOut : test?.received;
  const loading = valid && (!settled || (live ? lq.loading : tq.loading));
  const outUnit = !buying ? "USDC" : !live ? (demo ?? "") : (route?.token.symbol ?? instrument.unit);
  const demoLine = acc.data?.balances.find((b) => "asset_code" in b && b.asset_code === demo && b.asset_issuer === DEMO_ISSUER);
  const balance = buying ? (acc.data?.usdc ?? 0) : Number(demoLine?.balance ?? 0);
  const short = !live && !!acc.data && balance < Number(amt);
  const unchecked = consent === id;
  const needsConsent = !live && !!test && test.oracle === null;

  const switchMode = (m: Mode) => {
    setMode(m);
    if (m === "testnet") {
      setSide("buy");
      if (!TESTNET_ASSET[id]) setId("XAU");
      if (side === "sell" || Number(amount) > 100) setAmount("50");
    }
  };
  /** Keep the trade about the same size when the input changes from USDC to the asset, and back. */
  const flip = () => {
    if (received) setAmount(received.toFixed(received < 1 ? 5 : 2).replace(/\.?0+$/, ""));
    setSide(side === "buy" ? "sell" : "buy");
    setPicked(null);
  };

  const picker = (
    <select className="asset-select" aria-label="Asset" value={id} onChange={(e) => (setId(e.target.value), setPicked(null))}>
      {INSTRUMENTS.filter((i) => live || TESTNET_ASSET[i.id]).map((i) => (
        <option key={i.id} value={i.id}>
          {i.name}
        </option>
      ))}
    </select>
  );
  const usdc = <span className="asset-pill">USDC</span>;

  return (
    <div className="swap-page">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Swap</h1>
        <div className="seg" role="group" aria-label="Mode" style={{ width: 230 }}>
          <button aria-pressed={live} onClick={() => switchMode("live")}>
            Live prices
          </button>
          <button aria-pressed={!live} onClick={() => switchMode("testnet")}>
            Testnet swap
          </button>
        </div>
      </div>

      <div className="swap-card">
        <div className="swap-box">
          <div className="swap-box-label">
            <span>You pay</span>
            {!live && acc.data?.exists && <span className="num">Balance {fmtAmount(balance)}</span>}
          </div>
          <div className="swap-line">
            <input aria-label="Amount to pay" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => /^\d{0,12}(\.\d{0,6})?$/.test(e.target.value) && setAmount(e.target.value)} />
            {buying ? usdc : picker}
          </div>
        </div>
        <button className="swap-flip" aria-label="Switch direction" onClick={flip}>
          <SwapIcon size={16} />
        </button>
        <div className="swap-box">
          <div className="swap-box-label">
            <span>You receive{live ? ", after network fees" : ""}</span>
          </div>
          <div className="swap-line">
            <div className="swap-out" aria-live="polite">
              {loading ? <span className="skel" style={{ width: 140 }} /> : received ? fmtAmount(received) : <span className="faint">{valid ? DASH : "0"}</span>}
            </div>
            {buying ? picker : usdc}
          </div>
        </div>

        {live && quote && route && <LiveDetails q={quote} r={route} unit={outUnit} base={instrument.unit} />}
        {live && quote && route && <LiveNotes q={quote} r={route} />}
        {!live && test && <TestnetDetails q={test} unit={outUnit} />}
        {needsConsent && (
          <label className="callout warn row" style={{ gap: 8, cursor: "pointer" }}>
            <input type="checkbox" checked={unchecked} onChange={(e) => setConsent(e.target.checked ? id : null)} />
            <span>There is no oracle price to compare with right now. Swap anyway, protected only by the minimum received.</span>
          </label>
        )}
        {live && lq.error && settled && <div className="callout bad">Prices could not be loaded: {lq.error.message}</div>}
        {!live && tq.error && settled && <div className="callout bad">The testnet quote could not be loaded. Try again shortly.</div>}
        {!live && valid && settled && tq.data === null && !tq.loading && <div className="callout warn">The testnet pools cannot fill this amount. Try a smaller one.</div>}

        {live ? (
          <button className="btn lg block" disabled>
            Live orders are off
          </button>
        ) : !w.address ? (
          <button className="btn accent lg block" onClick={connect}>
            Connect wallet
          </button>
        ) : (
          <button
            className="btn accent lg block"
            disabled={!test || loading || busy || short || (needsConsent && !unchecked)}
            onClick={async () => {
              if (!test) return;
              setBusy(true);
              await executeRouter(test, needsConsent && unchecked);
              setBusy(false);
              revalidate(`account:${w.address}`);
              revalidate("router:");
            }}
          >
            {busy && <span className="spinner" />} {short ? `Not enough ${buying ? "test USDC" : demo}` : `Swap to ${outUnit}`}
          </button>
        )}
        <div className="note" style={{ textAlign: "center" }}>
          {live ? "Real mainnet prices, for comparison only. Use Testnet swap to try a transaction." : "Demo assets with no value, swapped in real Soroswap and Aquarius testnet pools. Maximum slippage 0.5%."}
        </div>
        {!live && w.address && <AccountSetup compact />}
      </div>

      {live && quote && (
        <section className="col" style={{ gap: 8 }} aria-label="Routes">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 className="section-title">Routes compared</h2>
            <span className="row faint" style={{ fontSize: 12 }}>
              <span className={age > STALE_SECONDS ? "warn" : ""}>{age > STALE_SECONDS ? "Prices are out of date" : `${age} sec ago`}</span>
              <button className="btn sm" onClick={() => void lq.refetch()}>
                Refresh
              </button>
            </span>
          </div>
          <div className="route-list">
            {quote.routes.map((r) => (
              <RouteRow key={routeKey(r)} r={r} best={r === usable[0]} fastest={r === fastest} selected={r === route} unit={side === "buy" ? r.token.symbol : "USDC"} onSelect={() => setPicked(routeKey(r))} />
            ))}
            {quote.routes.length === 0 && <div className="callout">No venue can fill this amount right now.</div>}
          </div>
          {quote.unavailable.map((u) => (
            <div key={u.venue + u.token + u.chain} className="note">
              {VENUE_NAMES[u.venue]} ({u.token} on {u.chain}): {u.reason}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
