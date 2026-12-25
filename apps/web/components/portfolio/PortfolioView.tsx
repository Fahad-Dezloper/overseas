"use client";
import { StrKey } from "@stellar/stellar-sdk";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@/hooks/useQuery";
import { useWallet } from "@/hooks/useWallet";
import { assetsOf } from "@/lib/assets";
import { explorer } from "@/lib/config";
import { fmtUsd, NONE, shortAddr } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { remote, type RemoteAccount } from "@/lib/remote";
import { OpenOrders } from "../spot/OpenOrders";
import { BaseOrders } from "../swap/BaseOrders";
import { TokenCard } from "../swap/TokenCard";
import { Empty, Note, Skeleton } from "../ui/Feedback";
import { ArrowRight, Close, External, Lock, Search } from "../ui/icons";
import { useConnect } from "../wallet/useConnect";
import { AccountSetup } from "../wallet/AccountSetup";
import { BringBack } from "./BringBack";
import { History } from "./History";
import { HoldingsTable, useHoldings } from "./HoldingsTable";

export function PortfolioView() {
  const w = useWallet();
  const { id: n } = useNetwork();
  const connect = useConnect();
  const [watched, setWatched] = useState<string | null>(null);
  const address = w.address ?? watched ?? undefined;
  if (address) return <Holdings address={address} watching={!w.address} onStop={() => setWatched(null)} />;
  return (
    <div className="page portfolio-start">
      <h1>
        Everything you own, <span>on both networks</span>
      </h1>
      <p>Currencies, gold and bonds in your Stellar wallet and in your account on Base.</p>
      <div className="start-row">
        <WatchForm onWatch={setWatched} />
        <button className="btn accent" disabled={w.status === "connecting"} onClick={() => void connect()}>
          {w.status === "connecting" && <span className="spinner" />} Connect wallet
        </button>
      </div>
      <section className="own" aria-label="What you can own">
        <h2>What you can own</h2>
        <div className="token-cards">
          {assetsOf(n).map((a) => (
            <TokenCard key={a.id} asset={a} />
          ))}
        </div>
      </section>
    </div>
  );
}

function WatchForm({ onWatch }: { onWatch: (a: string) => void }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className="watch"
      onSubmit={(e) => {
        e.preventDefault();
        const a = text.trim();
        if (StrKey.isValidEd25519PublicKey(a)) onWatch(a);
        else setBad(true);
      }}
    >
      <span className={`watch-pill${bad ? " invalid" : ""}`}>
        <Search size={18} />
        <input aria-label="Look at any Stellar address" placeholder="Look at any Stellar address" autoComplete="off" spellCheck={false} aria-invalid={bad} aria-describedby={bad ? "watch-error" : undefined} value={text} onChange={(e) => (setText(e.target.value), setBad(false))} />
        <button aria-label="View this address">
          <ArrowRight size={16} />
        </button>
      </span>
      {bad && (
        <p id="watch-error" className="help down" role="alert">
          That is not a Stellar address. It starts with G and has 56 characters.
        </p>
      )}
    </form>
  );
}

type Tab = "holdings" | "orders" | "history";
const TAB_LABEL: Record<Tab, string> = { holdings: "Holdings", orders: "Orders", history: "History" };

function Holdings({ address, watching, onStop }: { address: string; watching: boolean; onStop: () => void }) {
  // In the address, so that other pages can link straight to a tab.
  const tab = (useSearchParams().get("tab") ?? "holdings") as Tab;
  const setTab = (t: Tab) => window.history.replaceState(null, "", t === "holdings" ? "/portfolio" : `/portfolio?tab=${t}`);
  const net = useNetwork();
  const n = net.id;
  const { acc, held, stats, stellarRows, baseRows } = useHoldings(address);
  const ready = remote.availability(n).ready;
  const baseAccount = useQuery<RemoteAccount>(ready ? `remote:account:${n}:${address}` : null, () => remote.account(n, address));

  const all = [...stellarRows, ...baseRows];
  const total = all.reduce((s, r) => s + (r.usd ?? 0), 0);
  const unpriced = all.filter((r) => r.usd === null).length;
  // Someone else's address shows its orders only where they can be read, which is on Base.
  const tabs: Tab[] = ready || !watching ? ["holdings", "orders", "history"] : ["holdings", "history"];
  const current = tabs.includes(tab) ? tab : "holdings";

  return (
    <div className="page">
      <div className="portfolio-head">
        <div>
          <h1 className="help">Total value{net.id === "testnet" && ", test money"}</h1>
          <div className="total num">{acc.data ? fmtUsd(total) : acc.error ? NONE : <Skeleton width={180} height={38} />}</div>
          <div className="help">
            {watching ? "Looking at" : "Wallet"} {shortAddr(address, 6)}
            {unpriced > 0 && ` · ${unpriced} without a price, not counted`}
          </div>
        </div>
        {watching && (
          <button className="btn" onClick={onStop}>
            <Close size={14} /> Stop viewing
          </button>
        )}
      </div>

      <div className="tabs pills" role="group" aria-label="Show">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === current} onClick={() => setTab(t)}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {current === "holdings" && (
        <>
          {acc.error && acc.data && <Note tone="warn">Balances could not be refreshed. {acc.error.message}</Note>}

          <HoldingsPanel title="Stellar wallet" sub={shortAddr(address, 6)} href={explorer.account(n, address)}>
            {!acc.data ? (
              acc.error ? (
                <Empty title="Balances could not be loaded" error onRetry={() => void acc.refetch()}>
                  {acc.error.message}
                </Empty>
              ) : (
                <div className="stack pad">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} width="100%" height={36} />
                  ))}
                </div>
              )
            ) : !acc.data.exists ? (
              <Empty title={`This account is not open on ${net.label} yet`}>{n === "testnet" ? "Get test money to open it." : "Send it at least 3 XLM to open it."}</Empty>
            ) : (
              <HoldingsTable rows={stellarRows} stats={stats} chain="Stellar" />
            )}
            {!watching && <AccountSetup compact />}
          </HoldingsPanel>

          <HoldingsPanel
            title="Your account on Base"
            sub={baseAccount.data ? shortAddr(baseAccount.data.address, 6) : "Controlled by your Stellar wallet"}
            href={baseAccount.data && explorer.baseAddress(n, baseAccount.data.address)}
          >
            {ready && (
              <p className="control">
                <Lock size={16} />
                <span>
                  Controlled only by <strong>{watching ? "Stellar wallet" : "your Stellar wallet"} {shortAddr(address, 6)}</strong>. It has no key of its own: every sale needs that wallet&apos;s signature.
                </span>
              </p>
            )}
            {!ready ? (
              <Empty title="Not open yet">{remote.availability(n).reason}</Empty>
            ) : held.error ? (
              <Empty title="Your holdings on Base could not be loaded" error onRetry={() => void held.refetch()}>
                {held.error.message}
              </Empty>
            ) : !held.data ? (
              <div className="stack pad">
                <Skeleton width="100%" height={36} />
              </div>
            ) : baseRows.length === 0 ? (
              <Empty title="Nothing here yet">Gold and currencies you buy on Base will sit here.</Empty>
            ) : (
              <HoldingsTable rows={baseRows} stats={stats} chain="Base" />
            )}
            {!watching && baseRows.some((r) => r.key === "USDC") && <BringBack address={address} />}
          </HoldingsPanel>
        </>
      )}
      {current === "orders" && ready && <BaseOrders address={address} />}
      {current === "orders" && !watching && <OpenOrders />}
      {current === "history" && <History address={address} />}
    </div>
  );
}

function HoldingsPanel({ title, sub, href, children }: { title: string; sub: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="panel" aria-label={title}>
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="help">{sub}</span>
        {href && (
          <a className="link push" href={href} target="_blank" rel="noreferrer">
            Explorer <External size={11} />
          </a>
        )}
      </div>
      {children}
    </section>
  );
}
