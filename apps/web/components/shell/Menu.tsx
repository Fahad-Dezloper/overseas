"use client";
/** The menu at the bottom of the screen: slide or press to change page, and open it to reach orders, history, settings and every market. */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMarkets } from "@/hooks/useMarkets";
import { assetsOf } from "@/lib/assets";
import { useNetwork } from "@/lib/network";
import { Clock, Close, Dots, Orders, Sliders } from "../ui/icons";
import { Change, Price } from "../ui/Price";
import { TokenLogo } from "../ui/TokenLogo";
import { SettingsModal } from "./SettingsModal";

const PAGES = [
  { href: "/swap", label: "Swap" },
  { href: "/spot", label: "Spot" },
  { href: "/portfolio", label: "Portfolio" },
] as const;

/** Movement in pixels below which a press is a plain click on a page. */
const TAP = 6;

export function Menu() {
  const path = usePathname();
  const router = useRouter();
  const net = useNetwork();
  const { stats } = useMarkets();
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  /** Where the highlight is while it is being dragged, in pages from the left. */
  const [drag, setDrag] = useState<number | null>(null);
  /** The page asked for, so the highlight moves before the page has loaded. */
  const [next, setNext] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);
  const here = PAGES.findIndex((p) => path.startsWith(p.href));

  useEffect(() => {
    setNext(null);
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const from = e.clientX;
    let at: number | null = null;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId || (at === null && Math.abs(m.clientX - from) < TAP)) return;
      // Taken over only now: capturing at once would swallow plain clicks on the links.
      if (at === null) el.setPointerCapture(e.pointerId);
      at = Math.min(Math.max(((m.clientX - rect.left) / rect.width) * PAGES.length - 0.5, 0), PAGES.length - 1);
      setDrag(at);
    };
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (at === null) return;
      const to = Math.round(at);
      setDrag(null);
      if (u.type !== "pointerup" || to === here) return;
      setNext(to);
      router.push(PAGES[to]!.href);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const at = drag ?? next ?? here;
  return (
    <nav ref={box} className="menu" data-open={open} aria-label="Main">
      <div className="menu-more" id="menu-more" inert={!open}>
        <div>
          <div className="menu-panel">
            <div className="menu-quick">
              <Link href="/portfolio?tab=orders" onClick={() => setOpen(false)}>
                <Orders size={18} /> Orders
              </Link>
              <Link href="/portfolio?tab=history" onClick={() => setOpen(false)}>
                <Clock size={18} /> History
              </Link>
              <button
                onClick={() => {
                  setOpen(false);
                  setSettings(true);
                }}
              >
                <Sliders size={18} /> Settings
              </button>
            </div>
            <ul className="menu-grid">
              {assetsOf(net.id).map((a, i) => (
                <li key={a.id} style={{ "--i": i } as React.CSSProperties}>
                  <Link href={`/spot/${a.id}`} aria-current={path.toLowerCase() === `/spot/${a.id}`.toLowerCase() ? "page" : undefined} onClick={() => setOpen(false)}>
                    <TokenLogo asset={a} size={30} badge={false} />
                    <strong>{a.code}</strong>
                    <span className="help ellipsis">{a.name}</span>
                    <Price value={stats[a.id]?.price} dp={a.dp} className="menu-price" />
                    <Change pct={stats[a.id]?.changePct} className="help-size" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="menu-bar">
        <div className="menu-pages" data-held={drag !== null} onPointerDown={onPointerDown} onDragStart={(e) => e.preventDefault()}>
          {at >= 0 && <span className="menu-thumb" style={{ transform: `translateX(${at * 100}%)` }} aria-hidden />}
          {PAGES.map(({ href, label }, i) => (
            <Link key={href} href={href} aria-current={i === here ? "page" : undefined} data-lit={i === Math.round(at)} onClick={() => i !== here && setNext(i)}>
              {label}
            </Link>
          ))}
        </div>
        <button className="menu-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="menu-more" aria-label={open ? "Close" : "More: orders, history, settings and all markets"}>
          <Dots size={22} />
          <Close size={18} />
        </button>
      </div>
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </nav>
  );
}
