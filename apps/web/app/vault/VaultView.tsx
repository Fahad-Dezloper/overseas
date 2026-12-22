"use client";
import { useState } from "react";
import { NumField } from "@/components/trade/OrderTicket";
import { useConnect } from "@/components/wallet/WalletButton";
import { useNow } from "@/hooks/useNow";
import { revalidate, useQuery } from "@/hooks/useQuery";
import { useMarkets } from "@/hooks/useVenue";
import { useAccount, useExchangeConfig, usePendingWithdrawals, useShares, useWallet } from "@/hooks/useWallet";
import { api, type ApiVault } from "@/lib/api";
import { contractTx } from "@/lib/chain/tx";
import { DASH, fmtDuration, fmtNum, fmtPct, fmtSignedUsd, fmtUsd, fmtUsdCompact, toUsdcRaw, usdc } from "@/lib/format";
import { metaOf } from "@/lib/markets";

/** Shares carry 6 more decimals than USDC (virtual-share offset), see apps/api sharePrice. */
const SHARE_DECIMALS = 13;
const shares = (raw: bigint | string) => Number(raw) / 10 ** SHARE_DECIMALS;

function Exposure() {
  const { data } = useMarkets();
  const max = Math.max(1, ...(data ?? []).map((m) => Math.max(m.oiLong, m.oiShort)));
  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">Exposure by market</span>
        <span className="faint" style={{ marginLeft: "auto", fontSize: 11 }}>
          The vault is short what traders are long
        </span>
      </div>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>Market</th>
              <th className="right">Short OI</th>
              <th style={{ width: "36%" }} className="hide-sm" />
              <th className="right">Long OI</th>
              <th className="right">Vault net</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((m) => {
              const net = m.oiShort - m.oiLong;
              return (
                <tr key={m.id}>
                  <td style={{ fontWeight: 600 }}>{metaOf(m.id).pair}</td>
                  <td className="right num">{fmtUsdCompact(m.oiShort)}</td>
                  <td className="hide-sm">
                    <div className="skew">
                      <span className="skew-l">
                        <span style={{ width: `${(m.oiShort / max) * 100}%`, background: "var(--down)" }} />
                      </span>
                      <span className="skew-r">
                        <span style={{ width: `${(m.oiLong / max) * 100}%`, background: "var(--up)" }} />
                      </span>
                    </div>
                  </td>
                  <td className="right num">{fmtUsdCompact(m.oiLong)}</td>
                  <td className="right num" title="Positive: vault is net long the asset">
                    {fmtSignedUsd(net, 0)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function YourPosition({ v }: { v?: ApiVault }) {
  const w = useWallet();
  const connect = useConnect();
  const now = useNow();
  const acc = useAccount(w.address);
  const sh = useShares(w.address);
  const pend = usePendingWithdrawals(w.address);
  const cfg = useExchangeConfig();
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const price = v?.sharePrice ?? 1;
  const myShares = sh.data !== undefined ? shares(sh.data) : undefined;
  const pending = pend.data ?? [];
  const n = Number(amount);
  const refresh = () => {
    revalidate(`chain:`);
    revalidate(`account:${w.address}`);
    revalidate("vault");
  };
  const run = async (label: string, fn: Parameters<typeof contractTx>[1]) => {
    setBusy(true);
    const ok = await contractTx(label, fn);
    setBusy(false);
    if (ok) {
      setAmount("");
      refresh();
    }
  };

  if (!w.address)
    return (
      <div className="panel">
        <div className="panel-body col" style={{ gap: 10 }}>
          <span className="panel-title">Provide liquidity</span>
          <span className="note">Deposit test USDC to earn trading fees, borrow fees and traders&apos; losses, and take the other side of their wins.</span>
          <button className="btn primary block" onClick={connect}>
            Connect wallet
          </button>
        </div>
      </div>
    );

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "deposit"} onClick={() => setTab("deposit")}>
            Deposit
          </button>
          <button role="tab" aria-selected={tab === "withdraw"} onClick={() => setTab("withdraw")}>
            Withdraw
          </button>
        </div>
      </div>
      <div className="panel-body col" style={{ gap: 10 }}>
        <div className="kv">
          <span>Your shares</span>
          <span className="num">{myShares !== undefined ? fmtNum(myShares, 4) : DASH}</span>
        </div>
        <div className="kv">
          <span>Value</span>
          <span className="num">{myShares !== undefined ? fmtUsd(myShares * price) : DASH}</span>
        </div>
        {tab === "deposit" ? (
          <>
            <NumField label="Amount" value={amount} onChange={setAmount} unit="USDC" invalid={!!acc.data && n > acc.data.usdc} />
            <div className="kv">
              <span>Wallet</span>
              <span className="num">{acc.data?.hasUsdcTrust ? `${fmtNum(acc.data.usdc)} USDC` : "No USDC trustline"}</span>
            </div>
            <div className="kv">
              <span>Shares received (est.)</span>
              <span className="num">{n > 0 ? fmtNum(n / price, 4) : DASH}</span>
            </div>
            <button className="btn primary block" disabled={!(n > 0) || busy || (!!acc.data && n > acc.data.usdc)} onClick={() => run(`Deposit ${fmtUsd(n)}`, (ex, from) => ex.deposit({ from, amount: toUsdcRaw(n) }))}>
              {busy ? <span className="spinner" /> : null} Deposit
            </button>
          </>
        ) : (
          <>
            <NumField label="Shares" value={amount} onChange={setAmount} unit={n > 0 ? `≈ ${fmtUsd(n * price)}` : "shares"} invalid={myShares !== undefined && n > myShares} />
            <div className="note">Withdrawals have a {cfg.data ? fmtDuration(Number(cfg.data.withdraw_cooldown)) : "…"} cooldown so LPs can&apos;t exit just ahead of a known loss. Shares keep earning until withdrawn.</div>
            <button
              className="btn block"
              disabled={!(n > 0) || busy || (myShares !== undefined && n > myShares)}
              onClick={() => run(`Request withdrawal of ${fmtNum(n, 4)} shares`, (ex, owner) => ex.request_withdraw({ owner, shares: BigInt(Math.floor(n * 10 ** SHARE_DECIMALS)) }))}
            >
              Request withdrawal
            </button>
          </>
        )}
        {pending.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <div className="divider" style={{ margin: "4px 0" }} />
            <span className="panel-title">Pending withdrawal</span>
            {pending.map((p, i) => {
              const left = Number(p.unlock_at) - now;
              return (
                <div key={i} className="kv">
                  <span className="num">
                    {fmtNum(shares(p.shares), 4)} shares · {fmtUsd(shares(p.shares) * price)}
                  </span>
                  <span className="num">{now && left > 0 ? `unlocks in ${fmtDuration(left)}` : "unlocked"}</span>
                </div>
              );
            })}
            <div className="row" style={{ gap: 6 }}>
              <button className="btn primary grow" disabled={busy || pending.every((p) => Number(p.unlock_at) > now)} onClick={() => run("Withdraw", (ex, owner) => ex.withdraw({ owner }))}>
                Withdraw
              </button>
              <button className="btn" disabled={busy} onClick={() => run("Cancel withdrawal", (ex, owner) => ex.cancel_withdraw({ owner }))}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function VaultView() {
  const q = useQuery<ApiVault>("vault", () => api.vault(), { refreshMs: 15_000 });
  const v = q.data;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Liquidity vault</h1>
        <p>A USDC pool that takes the other side of every trade on the Soroban exchange. Its value is marked to traders&apos; unrealised PnL every time it is read.</p>
      </div>
      <div className="statgrid">
        <div className="stat">
          <span className="stat-label">TVL (net asset value)</span>
          <span className="stat-value num">{v ? fmtUsdCompact(usdc(v.nav)) : <span className="skel" />}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Share price</span>
          <span className="stat-value num">{v ? v.sharePrice.toFixed(6) : <span className="skel" />}</span>
        </div>
        <div className="stat">
          <span className="stat-label" title="Maximum payouts reserved for open positions, as a share of vault assets">
            Utilisation
          </span>
          <span className="stat-value num">{v ? fmtPct(v.utilizationOfAssets) : <span className="skel" />}</span>
        </div>
        <div className="stat">
          <span className="stat-label" title="Annualised share-price growth over the stored history">
            APR (est.)
          </span>
          <span className="stat-value num">{v ? (v.aprEstimate !== null ? fmtPct(v.aprEstimate) : <span className="faint">collecting</span>) : <span className="skel" />}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Traders&apos; unrealised PnL</span>
          <span className="stat-value num">{v ? fmtSignedUsd(usdc(v.trader_pnl)) : <span className="skel" />}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Fills (24h)</span>
          <span className="stat-value num">{v ? v.trades24h.toLocaleString() : <span className="skel" />}</span>
        </div>
      </div>
      {q.error && !v && <div className="callout bad">Couldn&apos;t load the vault: {q.error.message}</div>}
      <div className="two-col">
        <Exposure />
        <YourPosition v={v} />
      </div>
    </div>
  );
}
