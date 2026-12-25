"use client";
import Link from "next/link";
import { useRemoteHoldings } from "@/hooks/useMarketOrder";
import { useMarkets, type MarketStat } from "@/hooks/useMarkets";
import { useAccount } from "@/hooks/useWallet";
import { assetOf, matchStellar, type Asset } from "@/lib/assets";
import { fmtAmount, fmtUsd, NONE } from "@/lib/format";
import { useNetwork } from "@/lib/network";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";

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

/** What an address holds on both chains, with dollar values. */
export function useHoldings(address?: string) {
  const { id: n } = useNetwork();
  const acc = useAccount(address);
  const held = useRemoteHoldings(address);
  const { stats } = useMarkets();
  const stellarRows: Row[] = (acc.data?.balances ?? [])
    .map((b) => {
      const asset = matchStellar(n, b.issuer ? b.code : undefined, b.issuer);
      const amount = Number(b.balance);
      return { key: `${b.code}:${b.issuer ?? ""}`, asset, code: b.code, amount, usd: value(asset, amount, stats), frozen: b.frozen };
    })
    .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  const baseRows: Row[] = (held.data ?? []).map((h) => {
    const listed = assetOf(n, h.assetId);
    const asset = listed && { ...listed, route: "base" as const }; // USDC can sit there too
    return { key: h.assetId, asset, code: h.assetId, amount: Number(h.amount), usd: value(asset, Number(h.amount), stats) };
  });

  return { acc, held, stats, stellarRows, baseRows };
}

export function HoldingsTable({ rows, stats, chain }: { rows: Row[]; stats: Record<string, MarketStat>; chain: string }) {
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
