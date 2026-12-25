"use client";
import { StrKey } from "@stellar/stellar-sdk";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useRemoteHoldings } from "@/hooks/useMarketOrder";
import { useMarkets, type MarketStat } from "@/hooks/useMarkets";
import { useQuery } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { assetOf, assetsOf, matchStellar, type Asset } from "@/lib/assets";
import { explorer } from "@/lib/config";
import { fmtAmount, fmtUsd, NONE, shortAddr } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { remote, type RemoteAccount } from "@/lib/remote";
import { OpenOrders } from "../spot/OpenOrders";
import { BaseOrders } from "../swap/BaseOrders";
import { TokenCard } from "../swap/TokenCard";
import { Empty, Note, Skeleton } from "../ui/Feedback";
import { ArrowRight, Close, External, Lock, Search } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { useConnect } from "../wallet/useConnect";
import { AccountSetup } from "../wallet/AccountSetup";
import { BringBack } from "./BringBack";
import { History } from "./History";

interface Row {
  key: string;
  asset?: Asset;
  code: string;
  amount: number;
  usd: number | null;
  frozen?: boolean;
}

/** Dollar value, or null when there is no price. USDC counts as one dollar. */
const value = (a: Asset | undefined, amount: number, stats: Record<string, MarketStat>): number | null => {
  if (amount === 0) return 0;
  if (a?.id === "USDC") return amount;
  const p = a && stats[a.id]?.price;
  return p ? amount * p : null;
};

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
  const acc = useAccount(address);
  const m = useMarkets();
  const ready = remote.availability(n).ready;
  const held = useRemoteHoldings(address);
  const baseAccount = useQuery<RemoteAccount>(ready ? `remote:account:${n}:${address}` : null, () => remote.account(n, address));

  const stellarRows: Row[] = (acc.data?.balances ?? [])
    .map((b) => {
      const asset = matchStellar(n, b.issuer ? b.code : undefined, b.issuer);
      const amount = Number(b.balance);
      return { key: `${b.code}:${b.issuer ?? ""}`, asset, code: b.code, amount, usd: value(asset, amount, m.stats), frozen: b.frozen };
    })
    .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  const baseRows: Row[] = (held.data ?? []).map((h) => {
    const listed = assetOf(n, h.assetId);
    const asset = listed && { ...listed, route: "base" as const }; // USDC can sit there too
    return { key: h.assetId, asset, code: h.assetId, amount: Number(h.amount), usd: value(asset, Number(h.amount), m.stats) };
  });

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
              <Table rows={stellarRows} stats={m.stats} chain="Stellar" />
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
              <Table rows={baseRows} stats={m.stats} chain="Base" />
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

function Table({ rows, stats, chain }: { rows: Row[]; stats: Record<string, MarketStat>; chain: string }) {
  return (
    <div className="table-wrap">
      <table className="holdings">
        <thead>
          <tr>
            <th>Asset</th>
            <th className="right hide-sm">Price</th>
            <th className="right hide-sm">Amount</th>
            <th className="right">Value</th>
            <th className="hide-sm">
              <span className="sr-only">Trade</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = r.asset && stats[r.asset.id];
            return (
              <tr key={r.key}>
                <td>
                  <span className="row">
                    {r.asset ? <TokenLogo asset={r.asset} size={32} /> : <span className="token-unknown">{r.code.slice(0, 2)}</span>}
                    <span>
                      <span className="strong block">
                        {r.code}
                        {r.frozen && <span className="tag bad">Frozen by issuer</span>}
                      </span>
                      <span className="help block">
                        {r.asset ? r.asset.name : "Not listed here"} · {chain}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="right hide-sm">
                  {r.asset?.id === "USDC" ? (
                    <Price value={1} dp={2} className="block" />
                  ) : r.asset && s?.price ? (
                    <>
                      <Price value={s.price} dp={r.asset.dp} className="block" />
                      <Change pct={s.changePct} className="help-size" />
                    </>
                  ) : (
                    <span className="faint">{NONE}</span>
                  )}
                </td>
                <td className="right num hide-sm">{fmtAmount(r.amount)}</td>
                <td className="right num">
                  <span className="strong block">{r.usd === null ? NONE : fmtUsd(r.usd)}</span>
                  <span className="help only-sm">{fmtAmount(r.amount)}</span>
                </td>
                <td className="right hide-sm">
                  {r.asset && r.asset.id !== "USDC" && r.asset.id !== "XLM" && (
                    <Link className="btn sm" href={`/spot/${r.asset.id}`}>
                      Trade
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
