"use client";
/** The click of the token wheel. Made in code, so there is no file to load. */
import { sound } from "./settings";

const RATE = 44_100;
const LENGTH = 0.009;
let ctx: AudioContext | null = null;
let click: AudioBuffer | null = null;

/** Browsers only allow sound after a press, so this runs when the wheel is grabbed. */
export function wakeSound(): void {
  if (!sound.get()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch {
    // No sound on this device. The wheel works without it.
  }
}

/** A short, low, wooden knock that fades within a few milliseconds. */
function makeClick(c: AudioContext): AudioBuffer {
  const buffer = c.createBuffer(1, Math.ceil(RATE * LENGTH), RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    const attack = Math.min(t / 0.0006, 1);
    const knock = Math.sin(2 * Math.PI * 560 * t) * Math.exp(-t / 0.0026);
    const snap = Math.sin(2 * Math.PI * 2_300 * t) * Math.exp(-t / 0.0007);
    data[i] = attack * (0.75 * knock + 0.35 * snap);
  }
  return buffer;
}

export function playClick(): void {
  if (!sound.get() || ctx?.state !== "running") return;
  click ??= makeClick(ctx);
  const source = ctx.createBufferSource();
  source.buffer = click;
  source.connect(ctx.destination);
  source.start();
}
