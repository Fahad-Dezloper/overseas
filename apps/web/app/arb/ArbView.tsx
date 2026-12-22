"use client";
import { Fragment, useState } from "react";
import { useConnect } from "@/components/wallet/WalletButton";
import { Arrow } from "@/components/ui/icons";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { api, type ApiArb, type ApiArbReport } from "@/lib/api";
import { executeDelivery, executeLoop, quoteDelivery, quoteTestnetLoop, type DeliveryQuote, type LoopQuote } from "@/lib/chain/paths";
import { friendlyError } from "@/lib/chain/errors";
import { DASH, fmtAgo, fmtNum, fmtUsd } from "@/lib/format";
import { toast } from "@/lib/toast";

function Route({ route }: { route: string[] }) {
  return (
    <span className="route">
      {route.map((a, i) => (
        <Fragment key={i}>
          {i > 0 && <Arrow size={11} className="faint" />}
          <span className="route-asset">{a}</span>
        </Fragment>
      ))}
    </span>
  );
}

const bpsCls = (b: number) => (b > 0 ? "up" : b < 0 ? "down" : "");

function Ladder({ r }: { r: ApiArbReport }) {
  const max = Math.max(1, ...r.quotes.map((q) => Math.abs(q.returnBps)));
  return (
    <div className="ladder">
      {r.quotes.map((q) => (
        <div key={q.size} className="ladder-row num">
          <span className="faint">{fmtUsd(q.size, 0)}</span>
          <span className="ladder-bar">
            <span style={{ width: `${(Math.abs(q.returnBps) / max) * 100}%`, background: q.returnBps >= 0 ? "var(--up)" : "var(--down)" }} />
          </span>
          <span className={bpsCls(q.returnBps)}>{(q.returnBps / 100).toFixed(3)}%</span>
          <span className={`hide-sm ${bpsCls(q.profit)}`}>{fmtUsd(q.profit, 4)}</span>
        </div>
      ))}
    </div>
  );
}

function MainnetScan() {
  const q = useQuery<ApiArb>("arb", () => api.arb(), { refreshMs: 60_000 });
  const [open, setOpen] = useState<string | null>(null);
  const d = q.data;
  const profitable = d?.reports.filter((r) => r.maxProfitableSize > 0).length ?? 0;
  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">Mainnet loops (read-only)</span>
        <span className="faint" style={{ marginLeft: "auto", fontSize: 11 }}>
          {d?.scannedAt ? `Scanned ${fmtAgo(Date.parse(d.scannedAt) / 1000)} · rescans every 5 min` : "Waiting for first scan…"}
        </span>
      </div>
      {d && (
        <div className="panel-body note" style={{ borderBottom: "1px solid var(--border)" }}>
          {profitable > 0 ? (
            <span>
              <strong className="up">{profitable} profitable loop{profitable > 1 ? "s" : ""}</strong> after the network fee.
            </span>
          ) : (
            <span>No loop is profitable right now: every route returns less USDC than it sends. That is what an efficient market looks like; gaps open when FX moves faster than Stellar order books reprice.</span>
          )}{" "}
          Each loop is one path payment, USDC → X → USDC, quoted by Horizon&apos;s strict-send path finder across order books and AMMs.
        </div>
      )}
      {d?.error && <div className="callout bad" style={{ margin: 12 }}>Last scan failed: {d.error}</div>}
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>Pivot</th>
              <th>Best route</th>
              <th className="right">Best size</th>
              <th className="right">Return</th>
              <th className="right hide-sm">Profit</th>
              <th className="right">Max profitable size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.loading &&
              [0, 1, 2, 3].map((i) => (
                <tr key={i}>
                  <td colSpan={7}>
                    <span className="skel" style={{ width: "100%" }} />
                  </td>
                </tr>
              ))}
            {d?.reports.map((r) => (
              <Fragment key={r.pivot}>
                <tr>
                  <td style={{ fontWeight: 600 }}>{r.pivot}</td>
                  <td>{r.best ? <Route route={["USDC", ...r.best.path, "USDC"]} /> : <span className="faint">No route</span>}</td>
                  <td className="right num">{r.best ? fmtUsd(r.best.size, 0) : DASH}</td>
                  <td className={`right num ${r.best ? bpsCls(r.best.returnBps) : ""}`}>{r.best ? `${(r.best.returnBps / 100).toFixed(3)}%` : DASH}</td>
                  <td className={`right num hide-sm ${r.best ? bpsCls(r.best.profit) : ""}`}>{r.best ? fmtUsd(r.best.profit, 4) : DASH}</td>
                  <td className="right num">{r.maxProfitableSize > 0 ? fmtUsd(r.maxProfitableSize, 0) : <span className="faint">None</span>}</td>
                  <td className="right">
                    {r.quotes.length > 0 && (
                      <button className="btn sm ghost" onClick={() => setOpen(open === r.pivot ? null : r.pivot)} aria-expanded={open === r.pivot}>
                        {open === r.pivot ? "Hide sizes" : "By size"}
                      </button>
                    )}
                  </td>
                </tr>
                {open === r.pivot && (
                  <tr>
                    <td colSpan={7} style={{ background: "var(--panel-2)" }}>
                      <Ladder r={r} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {q.error && !d && <div className="empty down">Couldn&apos;t load the scan: {q.error.message}</div>}
    </div>
  );
}

function TestnetLoop() {
  const w = useWallet();
  const connect = useConnect();
  const [size, setSize] = useState("100");
  const [quote, setQuote] = useState<LoopQuote | null>(null);
  const [busy, setBusy] = useState<"quote" | "exec" | null>(null);
  const n = Number(size);
  const find = async () => {
    setBusy("quote");
    try {
      const q = await quoteTestnetLoop(n);
      setQuote(q);
      if (!q) toast({ kind: "info", title: "No testnet loop found at that size" });
    } catch (e) {
      toast({ kind: "error", title: "Quote failed", body: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">Execute a loop on testnet</span>
      </div>
      <div className="panel-body col" style={{ gap: 10 }}>
        <div className="note">
          Testnet has a deliberately mispriced demo book, so a profitable loop exists. The minimum you receive is set to the USDC you send: if the loop isn&apos;t profitable when it lands,
          the whole transaction fails and only the network fee is spent.
        </div>
        <div className="row" style={{ gap: 8 }}>
          <label className="field grow">
            <span className="label">Size</span>
            <input inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value.replace(/[^0-9.]/g, ""))} />
            <span className="unit">USDC</span>
          </label>
          <button className="btn" style={{ height: 36 }} disabled={!(n > 0) || !!busy} onClick={find}>
            {busy === "quote" ? <span className="spinner" /> : null} Find loop
          </button>
        </div>
        {quote && (
          <div className="col" style={{ gap: 4 }}>
            <Route route={quote.route} />
            <div className="kv">
              <span>Receive</span>
              <span className="num">{fmtNum(quote.received, 4)} USDC</span>
            </div>
            <div className="kv">
              <span>Profit</span>
              <span className={`num ${bpsCls(quote.profit)}`}>
                {fmtUsd(quote.profit, 4)} ({(quote.returnBps / 100).toFixed(2)}%)
              </span>
            </div>
          </div>
        )}
        {!w.address ? (
          <button className="btn primary block" onClick={connect}>
            Connect wallet
          </button>
        ) : (
          <button
            className="btn primary block"
            disabled={!quote || quote.profit <= 0 || !!busy}
            onClick={async () => {
              if (!quote) return;
              setBusy("exec");
              await executeLoop(w.address!, quote);
              setBusy(null);
              revalidate(`account:${w.address}`);
            }}
          >
            {busy === "exec" ? <span className="spinner" /> : null}
            {quote && quote.profit <= 0 ? "Loop not profitable at this size" : "Execute atomically"}
          </button>
        )}
      </div>
    </div>
  );
}

function TakeDelivery() {
  const w = useWallet();
  const connect = useConnect();
  const [asset, setAsset] = useState("EURC");
  const [amount, setAmount] = useState("50");
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const qk = `${asset}:${n}`;
  const q = useQuery<DeliveryQuote | null>(n > 0 ? `delivery:${qk}` : null, () => quoteDelivery(asset, n), { refreshMs: 30_000 });
  const live = q.data ?? quote;
  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">Take delivery</span>
      </div>
      <div className="panel-body col" style={{ gap: 10 }}>
        <div className="note">Turn USDC (for example a closed position&apos;s payout) into the asset you traded, in one atomic path payment. On testnet these are demo assets issued by OrbitFX.</div>
        <div className="seg" role="group" aria-label="Asset">
          {["EURC", "GOLD", "CETES"].map((a) => (
            <button key={a} aria-pressed={asset === a} onClick={() => setAsset(a)}>
              {a}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="label">Pay</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          <span className="unit">USDC</span>
        </label>
        <div className="kv">
          <span>You receive (quote)</span>
          <span className="num">{q.loading ? <span className="skel" /> : live ? `${fmtNum(live.received, asset === "GOLD" ? 6 : 2)} ${asset}` : DASH}</span>
        </div>
        <div className="kv">
          <span>Route</span>
          <span>{live ? <Route route={live.route} /> : DASH}</span>
        </div>
        <div className="kv">
          <span>Max slippage</span>
          <span className="num">0.5%</span>
        </div>
        {!w.address ? (
          <button className="btn primary block" onClick={connect}>
            Connect wallet
          </button>
        ) : (
          <button
            className="btn primary block"
            disabled={!live || busy}
            onClick={async () => {
              if (!live) return;
              setQuote(live);
              setBusy(true);
              await executeDelivery(w.address!, live);
              setBusy(false);
              revalidate(`account:${w.address}`);
            }}
          >
            {busy ? <span className="spinner" /> : null} Convert to {asset}
          </button>
        )}
      </div>
    </div>
  );
}

export function ArbView() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Arbitrage</h1>
        <p>Cross-currency loops on Stellar&apos;s order books and AMMs. The scanner reads mainnet without signing anything; execution and take-delivery run on testnet from your wallet.</p>
      </div>
      <div className="two-col" style={{ gridTemplateColumns: "minmax(0,1fr) 340px" }}>
        <MainnetScan />
        <div className="col" style={{ gap: 12 }}>
          <TestnetLoop />
          <TakeDelivery />
        </div>
      </div>
    </div>
  );
}
