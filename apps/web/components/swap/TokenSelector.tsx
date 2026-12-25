"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMarkets } from "@/hooks/useMarkets";
import { CATEGORY_LABEL, routesOf, searchAssets, type Asset, type Category } from "@/lib/assets";
import { fmtAmount, fmtUsd } from "@/lib/format";
import { Search } from "../ui/icons";
import { Modal } from "../ui/Modal";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";

const TABS: (Category | "all")[] = ["all", "currency", "gold", "bond"];

interface Props {
  open: boolean;
  onClose: () => void;
  assets: Asset[];
  selected?: string;
  /** Balance as text, or undefined when no wallet is connected. */
  balanceOf?: (a: Asset) => string | undefined;
  onPick: (a: Asset) => void;
}

export function TokenSelector(p: Props) {
  return (
    <Modal open={p.open} onClose={p.onClose} label="Choose an asset" className="selector">
      <SelectorBody {...p} />
    </Modal>
  );
}

function SelectorBody({ onClose, assets, selected, balanceOf, onPick }: Props) {
  const { stats } = useMarkets();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Category | "all">("all");
  const [active, setActive] = useState(0);
  const list = useMemo(() => searchAssets(assets, query, tab), [assets, query, tab]);
  const rows = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Braces matter: newer browsers return a promise from these calls, which React would treat as cleanup.
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => setActive(0), [query, tab]);
  useEffect(() => {
    rows.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (a: Asset) => {
    onPick(a);
    onClose();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length);
    } else if (e.key === "Enter" && list[active]) {
      e.preventDefault();
      pick(list[active]);
    }
  };

  return (
    <>
      <div className="selector-search">
        <Search size={17} />
        <input
          ref={input}
          role="combobox"
          aria-expanded
          aria-controls="asset-options"
          aria-activedescendant={list[active] ? `asset-${list[active].id}` : undefined}
          aria-label="Search assets"
          placeholder="Search gold, euro, treasuries…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
        />
        <button className="esc" onClick={onClose}>
          <span className="show-md">Esc</span>
          <span className="hide-md">Close</span>
        </button>
      </div>
      <div className="chips" role="group" aria-label="Quick choice">
        {assets.slice(0, 4).map((a) => (
          <button key={a.id} onClick={() => pick(a)}>
            <TokenLogo asset={a} size={24} badge={false} /> {a.code}
          </button>
        ))}
      </div>
      <div className="tabs pills" role="group" aria-label="Category">
        {TABS.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => (setTab(t), input.current?.focus())}>
            {t === "all" ? "All" : CATEGORY_LABEL[t]}
          </button>
        ))}
      </div>
      <div ref={rows} id="asset-options" role="listbox" aria-label="Assets" className="selector-list">
        {list.map((a, i) => {
          const s = stats[a.id];
          const held = balanceOf?.(a);
          const amount = Number(held ?? 0);
          return (
            <div
              key={a.id}
              id={`asset-${a.id}`}
              role="option"
              aria-selected={a.id === selected}
              data-active={i === active}
              className="selector-row"
              onMouseMove={() => active !== i && setActive(i)}
              onClick={() => pick(a)}
            >
              <TokenLogo asset={a} size={36} />
              <div className="grow">
                <div className="strong">
                  {a.code}
                  {a.test && <span className="tag">Test</span>}
                </div>
                <div className="help ellipsis">
                  {a.name} · {routesOf(a).map((r) => (r === "base" ? "Base" : "Stellar")).join(" and ")}
                </div>
              </div>
              <div className="right">
                {held !== undefined && amount > 0 ? (
                  <>
                    <div className="num strong">{fmtAmount(amount)}</div>
                    <div className="help num">{s?.price ? fmtUsd(amount * s.price) : a.id === "USDC" ? fmtUsd(amount) : ""}</div>
                  </>
                ) : a.id === "USDC" ? null : (
                  <>
                    <Price value={s?.price} dp={a.dp} />
                    <div className="help">
                      <Change pct={s?.changePct} />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="empty">
            <strong>Nothing found</strong>
            <span>Only assets with a checked issuer are listed here.</span>
          </div>
        )}
      </div>
    </>
  );
}
