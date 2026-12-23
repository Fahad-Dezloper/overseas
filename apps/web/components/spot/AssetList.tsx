"use client";
import Link from "next/link";
import { useState } from "react";
import { useMarkets } from "@/hooks/useMarkets";
import { assetsOf, searchAssets } from "@/lib/assets";
import { useNetwork } from "@/lib/network";
import { Search } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";

export function AssetList({ active }: { active: string }) {
  const net = useNetwork();
  const { stats } = useMarkets();
  const [query, setQuery] = useState("");
  const list = searchAssets(assetsOf(net.id), query);
  return (
    <nav className="panel asset-list" aria-label="Assets">
      <label className="list-search">
        <Search size={15} />
        <input placeholder="Search" aria-label="Search assets" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="list-body">
        {list.map((a) => (
          <Link key={a.id} href={`/spot/${a.id}`} aria-current={a.id === active ? "page" : undefined} className="list-row">
            <TokenLogo asset={a} size={28} />
            <span className="grow">
              <span className="strong block">{a.code}</span>
              <span className="help block ellipsis">{a.name}</span>
            </span>
            <span className="right">
              <Price value={stats[a.id]?.price} dp={a.dp} className="block" />
              <Change pct={stats[a.id]?.changePct} className="help-size" />
            </span>
          </Link>
        ))}
        {list.length === 0 && <div className="empty">Nothing found</div>}
      </div>
    </nav>
  );
}
