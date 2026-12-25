"use client";
/** A wheel of tokens in a corner of the Swap page. Drag, scroll or press a token to bring it to the marker. */
import { useEffect, useId, useRef, useState } from "react";
import { assetsOf, type Asset } from "@/lib/assets";
import { playClick, wakeSound } from "@/lib/sound";
import { dragged, eased, nearest, resisted, STEP, turn } from "@/lib/wheel";
import { TokenLogo } from "../ui/TokenLogo";

export interface WheelItem {
  asset: Asset;
  /** Under the ticker: today's move. */
  note: React.ReactNode;
  /** What the wallet holds of it. */
  held?: string;
}

interface Props {
  corner: "top-left" | "bottom-right";
  label: string;
  items: WheelItem[];
  activeId: string;
  onSelect: (a: Asset) => void;
}

/** Scroll distance in pixels that turns the wheel by one token. */
const SCROLL_STEP = 60;
/** Tokens this far from the marker, in degrees, have faded out. */
const FADE = 84;
/** Movement in pixels below which a press counts as a tap. */
const TAP = 5;

const TICKS = Array.from({ length: 90 }, (_, i) => i * 4);
const SKY = assetsOf("mainnet");
const ORBITS = [
  { className: "inner", logos: SKY.slice(0, 4), size: 16 },
  { className: "outer", logos: SKY.slice(3), size: 20 },
];

export function TokenWheel({ corner, label, items, activeId, onSelect }: Props) {
  const id = useId();
  const count = items.length;
  const active = Math.max(items.findIndex((i) => i.asset.id === activeId), 0);
  const [pos, setPos] = useState(active);
  const [held, setHeld] = useState(false);
  const disc = useRef<HTMLDivElement>(null);
  /** The live turn. Kept outside React so that pointer moves between two renders are not lost. */
  const now = useRef({ pos: active, target: active, frame: 0, held: false, passed: active, timer: 0 });
  const latest = useRef({ items, activeId, onSelect });
  latest.current = { items, activeId, onSelect };

  const show = (next: number, audible: boolean) => {
    const s = now.current;
    s.pos = next;
    setPos(next);
    const at = nearest(next, latest.current.items.length);
    if (at !== s.passed && audible) playClick();
    s.passed = at;
  };

  const rollTo = (target: number, audible: boolean) => {
    const s = now.current;
    s.target = target;
    cancelAnimationFrame(s.frame);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return show(target, audible);
    let before = performance.now();
    const step = (t: number) => {
      const next = eased(s.pos, target, Math.max(t - before, 0));
      before = t;
      show(next, audible);
      if (next !== target) s.frame = requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
  };

  const choose = (index: number) => {
    const { items: list, activeId: current, onSelect: select } = latest.current;
    const at = nearest(index, list.length);
    rollTo(at, true);
    const picked = list[at]?.asset;
    if (picked && picked.id !== current) select(picked);
  };

  // Follows choices made elsewhere, such as the token list or the switch button.
  useEffect(() => {
    const s = now.current;
    if (!s.held && s.target !== active) rollTo(active, false);
  }, [active, count]);

  useEffect(() => {
    const el = disc.current;
    const s = now.current;
    if (!el) return;
    // React listens for scrolling passively, which would let the page move along with the wheel.
    const onScroll = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      wakeSound();
      const last = latest.current.items.length - 1;
      const by = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) / SCROLL_STEP;
      // One notch of a mouse wheel is one token, however far the browser says it scrolled.
      rollTo(Math.min(Math.max(s.target + Math.min(Math.max(by, -1), 1), 0), last), true);
      clearTimeout(s.timer);
      s.timer = window.setTimeout(() => choose(s.target), 160);
    };
    el.addEventListener("wheel", onScroll, { passive: false });
    return () => {
      el.removeEventListener("wheel", onScroll);
      cancelAnimationFrame(s.frame);
      clearTimeout(s.timer);
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    const angle = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    const s = now.current;
    const pressed = (e.target as Element).closest<HTMLElement>("[data-index]")?.dataset.index;
    const from = { x: e.clientX, y: e.clientY };
    let last = angle(e.clientX, e.clientY);
    let raw = s.pos;
    let moved = false;
    wakeSound();
    cancelAnimationFrame(s.frame);
    clearTimeout(s.timer);
    s.held = true;
    setHeld(true);
    el.setPointerCapture(e.pointerId);

    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      moved ||= Math.hypot(m.clientX - from.x, m.clientY - from.y) > TAP;
      if (!moved) return;
      const a = angle(m.clientX, m.clientY);
      raw = dragged(raw, turn(last, a));
      last = a;
      show(resisted(raw, latest.current.items.length), true);
    };
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      s.held = false;
      setHeld(false);
      choose(!moved && pressed !== undefined ? Number(pressed) : s.pos);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The bottom-right wheel lists its tokens upwards.
    const down = corner === "top-left" ? 1 : -1;
    const to = { ArrowDown: active + down, ArrowRight: active + down, ArrowUp: active - down, ArrowLeft: active - down, Home: 0, End: count - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    wakeSound();
    choose(to);
  };

  return (
    <div className="wheel" data-corner={corner} data-held={held}>
      <div
        ref={disc}
        className="wheel-disc"
        role="listbox"
        aria-label={label}
        aria-activedescendant={`${id}-${active}`}
        tabIndex={0}
        onPointerDown={onPointerDown}
        // Without this, grabbing a logo starts the browser's own image drag and cancels the turn.
        onDragStart={(e) => e.preventDefault()}
        onKeyDown={onKeyDown}
      >
        <div className="wheel-sky" aria-hidden>
          <span className="wheel-sun" />
          {ORBITS.map((o) => (
            <div key={o.className} className={`wheel-orbit ${o.className}`}>
              {o.logos.map((a, i) => (
                <span key={a.id} style={{ "--at": `${(i * 360) / o.logos.length}deg` } as React.CSSProperties}>
                  <span>
                    <TokenLogo asset={a} size={o.size} badge={false} />
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
        <svg className="wheel-rim" viewBox="-110 -110 220 220" aria-hidden>
          <circle r="100" />
          <g transform={`rotate(${-pos * STEP})`}>
            {TICKS.map((t, i) => (
              <path key={t} d={`M100 0h${i % 4 === 2 ? 5 : 2.6}`} transform={`rotate(${t})`} />
            ))}
          </g>
        </svg>
        {items.map(({ asset, note, held: balance }, i) => {
          const a = (i - pos) * STEP;
          const off = Math.abs(a);
          return (
            <div
              key={asset.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              data-index={i}
              data-near={off < STEP / 2}
              className="wheel-token"
              style={{ "--a": `${a}deg`, "--size": 1 - Math.min(off / STEP, 2) * 0.09, opacity: Math.max(1 - off / FADE, 0), visibility: off < FADE ? undefined : "hidden" } as React.CSSProperties}
            >
              <span className="wheel-logo">
                <TokenLogo asset={asset} size={28} badge={false} />
              </span>
              <span className="wheel-label">
                <strong>{asset.code}</strong>
                <span className="num">{note}</span>
                {balance && <span className="num wheel-held">{balance} held</span>}
              </span>
            </div>
          );
        })}
      </div>
      <span className="wheel-marker" aria-hidden />
    </div>
  );
}
