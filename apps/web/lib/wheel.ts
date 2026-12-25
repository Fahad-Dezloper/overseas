/** Turning maths of the token wheel. A position is a token's place in the list; fractions are between two tokens. */

/** Degrees between two tokens on the rim. */
export const STEP = 16;
/** How far the wheel still gives when pulled past its first or last token. */
const GIVE = 0.3;

const clamp = (v: number, count: number) => Math.min(Math.max(v, 0), Math.max(count - 1, 0));

/** Signed turn from one angle to another in degrees, always the short way round. */
export const turn = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

/** Position after dragging the rim by `degrees`. */
export const dragged = (start: number, degrees: number): number => start - degrees / STEP;

/** What is shown while dragging: past the ends the wheel gets heavy instead of stopping dead. */
export function resisted(pos: number, count: number): number {
  const inside = clamp(pos, count);
  return inside + (pos - inside) * GIVE;
}

/** The token the wheel comes to rest on. */
export const nearest = (pos: number, count: number): number => clamp(Math.round(pos), count);

/** One frame of coming to rest: fast at first, then easing out. */
export function eased(pos: number, target: number, ms: number): number {
  const next = target + (pos - target) * Math.exp(-ms / 85);
  return Math.abs(next - target) < 0.002 ? target : next;
}
