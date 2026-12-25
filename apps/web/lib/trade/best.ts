/** Chooses the chain that leaves the user with the most, after every fee. Pure functions. */
import type { RouteKind } from "../assets";
import type { Quote, RouteOption } from "./quote";
import { MIN_BASE_USDC, type Side } from "./rules";

export interface BestInput {
  side: Side;
  amountIn: number;
  /** What the wallet holds of the token being sold, per chain. Missing when it is not known. */
  held?: Partial<Record<RouteKind, number>>;
  /** Chains that take orders right now. */
  open: RouteKind[];
  /** Largest order on Stellar in USDC. Base reports its own limit with the quote. */
  stellarLimit?: number;
  /** Test orders have no minimum on Base. */
  test?: boolean;
}

export interface ComparedOption extends RouteOption {
  /** Percent less than the best option. Zero for the best one, null when it is not comparable. */
  behind: number | null;
  best: boolean;
}

/** Why this order cannot use the option although it has a price. */
function blocked(o: RouteOption & { quote: Quote }, i: BestInput): string | undefined {
  if (!i.open.includes(o.route)) return "Not open yet";
  const usdc = i.side === "buy" ? i.amountIn : o.quote.received;
  if (o.route === "stellar" && i.stellarLimit !== undefined && usdc > i.stellarLimit) return "Amount is too large";
  if (i.side === "buy") return undefined;
  const held = i.held?.[o.route];
  if (held !== undefined && held < i.amountIn) return held > 0 ? "You hold less than this here" : "You hold none here";
  if (o.quote.maxUsdc !== undefined && o.quote.received > o.quote.maxUsdc) return "Amount is too large";
  if (o.route === "base" && !i.test && o.quote.received < MIN_BASE_USDC) return "Amount is too small";
  return undefined;
}

/** Best first. An option the user cannot use never wins while another one can be used. */
export function compareRoutes(options: RouteOption[], input: BestInput): ComparedOption[] {
  const priced = options.filter((o): o is RouteOption & { quote: Quote } => !!o.quote);
  const notes = new Map(priced.map((o) => [o.route, blocked(o, input)]));
  const usable = priced.filter((o) => !notes.get(o.route));
  const [best] = [...(usable.length ? usable : priced)].sort((a, b) => b.quote.received - a.quote.received);
  return options
    .map((o): ComparedOption => {
      const note = o.note ?? (o === best ? undefined : notes.get(o.route));
      return { ...o, note, best: o === best, behind: best && o.quote && !note ? (1 - o.quote.received / best.quote.received) * 100 : null };
    })
    .sort((a, b) => Number(b.best) - Number(a.best));
}
