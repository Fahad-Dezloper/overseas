/**
 * Best-price quotes between Stellar USDC and an instrument. Asks every venue that can reach one of
 * the instrument's tokens at the same time, checks each answer against the oracle and ranks them.
 * Quotes are for display: nothing here can build, sign or send a live transaction.
 */
import { CHAIN_NAMES, instrumentOf, rankQuotes, SWAP_USDC, toUnits, VENUE_NAMES, type Instrument, type RankedQuote, type RawQuote, type Side, type SwapQuote, type SwapToken, type VenueId } from "@orbitfx/sdk";
import { NoQuote } from "./http.js";
import type { Reference } from "./reference.js";

export type Quoter = (from: SwapToken, to: SwapToken, amount: string) => Promise<Omit<RawQuote, "token">>;

export class BadRequest extends Error {}

const CACHE_MS = 30_000;
const MAX_CACHE = 500;

export class SwapService {
  private readonly cache = new Map<string, { at: number; value: Promise<SwapQuote> }>();

  constructor(
    private readonly quoters: Record<VenueId, Quoter>,
    private readonly readRef: (i: Instrument) => Promise<Reference | null>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Identical requests within the cache window share one upstream call. */
  quote(id: string, side: string, amount: string): Promise<SwapQuote> {
    const instrument = instrumentOf(id);
    if (!instrument) throw new BadRequest("unknown instrument");
    if (side !== "buy" && side !== "sell") throw new BadRequest("side must be buy or sell");
    let units: bigint;
    try {
      units = toUnits(amount, side === "buy" ? SWAP_USDC.decimals : Math.min(...instrument.tokens.map((t) => t.decimals)));
    } catch (e) {
      throw new BadRequest((e as Error).message);
    }
    if (units === 0n) throw new BadRequest("amount must be greater than zero");

    const key = `${id}:${side}:${units}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.value;
    const value = this.fetch(instrument, side, amount);
    this.cache.delete(key);
    this.cache.set(key, { at: this.now(), value });
    if (this.cache.size > MAX_CACHE) this.cache.delete(this.cache.keys().next().value!);
    return value;
  }

  private async fetch(instrument: Instrument, side: Side, amount: string): Promise<SwapQuote> {
    const jobs = instrument.tokens.flatMap((token) => {
      const venues: VenueId[] = [];
      if (token.stellar) venues.push("stellar-dex");
      if (token.near) venues.push("near-intents");
      if (token.lifi) venues.push("lifi");
      return venues.map((venue) => ({ venue, token }));
    });
    const refJob = instrument.reference ? this.readRef(instrument).catch(() => null) : Promise.resolve(null);
    const results = await Promise.allSettled(jobs.map(({ venue, token }) => (side === "buy" ? this.quoters[venue](SWAP_USDC, token, amount) : this.quoters[venue](token, SWAP_USDC, amount))));
    const reference = await refJob;

    const quotes: RawQuote[] = [];
    const unavailable: SwapQuote["unavailable"] = [];
    results.forEach((r, i) => {
      const { venue, token } = jobs[i]!;
      if (r.status === "fulfilled") quotes.push({ ...r.value, token: { symbol: token.symbol, chain: token.chain } });
      else {
        if (!(r.reason instanceof NoQuote)) console.warn(JSON.stringify({ svc: "api.swap", venue: VENUE_NAMES[venue], token: token.symbol, err: String(r.reason) }));
        unavailable.push({ venue, token: token.symbol, chain: CHAIN_NAMES[token.chain], reason: r.reason instanceof NoQuote ? r.reason.message : "Did not respond" });
      }
    });
    return {
      instrument: instrument.id,
      side,
      amountIn: amount,
      quotedAt: new Date(this.now()).toISOString(),
      reference,
      referenceOk: !instrument.reference || reference !== null,
      routes: rankQuotes(quotes, side, Number(amount), reference?.usd ?? null),
      unavailable,
      execution: "quote-only",
    };
  }
}
