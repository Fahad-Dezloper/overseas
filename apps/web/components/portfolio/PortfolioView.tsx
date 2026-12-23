"use client";
import { StrKey } from "@stellar/stellar-sdk";
import Link from "next/link";
import { useState } from "react";
import { useRemoteHoldings } from "@/hooks/useMarketOrder";
import { useMarkets, type MarketStat } from "@/hooks/useMarkets";
import { useQuery } from "@/hooks/useQuery";
import { useAccount, useWallet } from "@/hooks/useWallet";
import { assetOf, matchStellar, type Asset } from "@/lib/assets";
import { explorer, NETWORKS } from "@/lib/config";
import { fmtAgo, fmtAmount, fmtUsd, NONE, shortAddr } from "@/lib/format";
import { fetchOperations } from "@/lib/horizon";
import { useNetwork } from "@/lib/network";
import { remote, type RemoteAccount } from "@/lib/remote";
import { describeOperation, type HistoryItem } from "@/lib/trade/orders";
import { OpenOrders } from "../spot/OpenOrders";
import { BaseOrders } from "../swap/BaseOrders";
import { Empty, Note, Skeleton } from "../ui/Feedback";
import { Close, External, WalletIcon } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { useConnect } from "../wallet/useConnect";
import { AccountSetup } from "../wallet/AccountSetup";
import { BringBack } from "./BringBack";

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
  const connect = useConnect();
  const [watched, setWatched] = useState<string | null>(null);
  const address = w.address ?? watched ?? undefined;
  if (address) return <Holdings address={address} watching={!w.address} onStop={() => setWatched(null)} />;
  return (
    <div className="page portfolio-start">
      <WalletIcon size={36} />
      <h1>Everything you own, on both networks</h1>
      <p>Connect your Stellar wallet to see your currencies, gold and bonds, and where each one sits.</p>
      <button className="btn accent cta" disabled={w.status === "connecting"} onClick={() => void connect()}>
        {w.status === "connecting" && <span className="spinner" />} Connect wallet
      </button>
      <WatchForm onWatch={setWatched} />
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
      <label htmlFor="watch" className="help">
        Or look at any Stellar address
      </label>
      <div className="row">
        <span className={`field grow${bad ? " invalid" : ""}`}>
          <input id="watch" placeholder="G…" autoComplete="off" spellCheck={false} aria-invalid={bad} aria-describedby={bad ? "watch-error" : undefined} value={text} onChange={(e) => (setText(e.target.value), setBad(false))} />
        </span>
        <button className="btn tall">View</button>
      </div>
      {bad && (
        <p id="watch-error" className="help down" role="alert">
          That is not a Stellar address. It starts with G and has 56 characters.
        </p>
      )}
    </form>
  );
}

function Holdings({ address, watching, onStop }: { address: string; watching: boolean; onStop: () => void }) {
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
          <Empty title="Nothing here yet">Gold, francs, Singapore dollars and pounds you buy will sit here.</Empty>
        ) : (
          <Table rows={baseRows} stats={m.stats} chain="Base" />
        )}
        {!watching && baseRows.some((r) => r.key === "USDC") && <BringBack address={address} />}
      </HoldingsPanel>

      {ready && <BaseOrders address={address} />}
      {!watching && <OpenOrders />}
      <History address={address} />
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

const PAGE = 12;

function History({ address }: { address: string }) {
  const { id: n } = useNetwork();
  const [shown, setShown] = useState(PAGE);
  const q = useQuery<HistoryItem[]>(`history:${n}:${address}`, async () => (await fetchOperations(n, address)).map((o) => describeOperation(n, address, o)), { refreshMs: 30_000 });
  return (
    <section className="panel" aria-labelledby="history">
      <div className="panel-head">
        <h2 id="history">History</h2>
        <span className="help">On Stellar {NETWORKS[n].label.toLowerCase()}</span>
      </div>
      {!q.data ? (
        q.error ? (
          <Empty title="History could not be loaded" error onRetry={() => void q.refetch()}>
            {q.error.message}
          </Empty>
        ) : (
          <div className="stack pad">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} width="100%" height={28} />
            ))}
          </div>
        )
      ) : q.data.length === 0 ? (
        <Empty title="No activity yet" />
      ) : (
        <>
          <ul className="history">
            {q.data.slice(0, shown).map((h) => (
              <li key={h.id}>
                <span className="grow">
                  <span className="strong block">
                    {h.title}
                    {!h.ok && <span className="tag bad">Failed</span>}
                  </span>
                  <span className="help">{fmtAgo(h.time)}</span>
                </span>
                <span className="right num">
                  {h.in && (
                    <span className="up block">
                      +{fmtAmount(h.in.amount)} {h.in.code}
                    </span>
                  )}
                  {h.out && (
                    <span className={`block ${h.in ? "help" : ""}`}>
                      -{fmtAmount(h.out.amount)} {h.out.code}
                    </span>
                  )}
                </span>
                <a className="icon-btn" href={explorer.tx(n, h.hash)} target="_blank" rel="noreferrer" aria-label={`View ${h.title.toLowerCase()} in the explorer`}>
                  <External size={14} />
                </a>
              </li>
            ))}
          </ul>
          {q.data.length > shown && (
            <button className="btn ghost block" onClick={() => setShown((s) => s + PAGE)}>
              Show more
            </button>
          )}
        </>
      )}
    </section>
  );
}
