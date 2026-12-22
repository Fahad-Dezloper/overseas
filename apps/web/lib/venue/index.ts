import { sorobanVenue } from "./soroban";
import type { Venue } from "./types";

/**
 * The active venue. Only the Soroban exchange is implemented today; another venue plugs in by
 * implementing `Venue` and being selected here (e.g. by NEXT_PUBLIC_VENUE).
 */
const VENUES: Record<string, Venue> = { soroban: sorobanVenue };

export const venue: Venue = VENUES[process.env.NEXT_PUBLIC_VENUE ?? "soroban"] ?? sorobanVenue;
export * from "./types";
