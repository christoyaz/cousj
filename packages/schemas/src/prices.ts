// The three reads of a seat's cost share (x3-pricing-impact §4.1):
// get_trip_prices, get_trip_price_breakdown and preview_seat_share. Amounts are whole US cents, computed by the
// server only; an answer is null while features.pricing is off.
import { z } from 'zod';

const count = z.number().int().nonnegative();
const measure = z.number().nonnegative();
const state = z.enum(['priced', 'free', 'unavailable']);

export type SeatShareState = z.infer<typeof state>;

export interface SeatShare {
  state: SeatShareState;
  perSeatMinor: number;
  /** At the official rate, down to 1,000; null with no rate. */
  perSeatLbp: number | null;
}

export interface TripPrice extends SeatShare {
  tripId: string;
  /** The caller's own lock, or what their pending request showed. */
  lockedMinor: number | null;
  finalMinor: number | null;
}

export interface SeatShareWorking {
  distanceM: number;
  energyPer100km: number;
  energyUnit: 'l' | 'kwh';
  peakFactor: number;
  lbpPerUsd: number;
  energyCostLbp: number;
  driverWeight: number;
  minimumApplied: boolean;
}

export interface TripPriceBreakdown extends TripPrice {
  passengers: number | null;
  /** Why there is no amount, when the state is `unavailable`. */
  unavailable: string | null;
  /** Null when nothing was worked out: a free or an unavailable amount. */
  working: SeatShareWorking | null;
  car: { make: string; model: string; year: number; source: string } | null;
  fuel: { source: string; effectiveOn: string } | null;
}

const share = { state, per_seat_minor: count, per_seat_lbp: count.nullable() };
const row = z.object({
  ...share,
  trip_id: z.string(),
  my_locked_minor: count.nullable(),
  my_final_minor: count.nullable(),
});

function readShare(s: {
  state: SeatShareState;
  per_seat_minor: number;
  per_seat_lbp: number | null;
}): SeatShare {
  return { state: s.state, perSeatMinor: s.per_seat_minor, perSeatLbp: s.per_seat_lbp };
}

function readRow(r: z.infer<typeof row>): TripPrice {
  return {
    ...readShare(r),
    tripId: r.trip_id,
    lockedMinor: r.my_locked_minor,
    finalMinor: r.my_final_minor,
  };
}

export function parseTripPrices(answer: unknown): TripPrice[] | null {
  const parsed = z.array(row).safeParse(answer);
  return parsed.success ? parsed.data.map(readRow) : null;
}

const worked = z.object({
  distance_m: count,
  energy_per_100km: measure,
  energy_unit: z.enum(['l', 'kwh']),
  peak_factor: measure,
  fx_lbp_per_usd: measure,
  energy_cost_lbp: measure,
  driver_weight: measure,
  minimum_applied: z.boolean(),
});

const notWorked = z.object({
  passengers: count.optional(),
  unavailable: z.string().optional(),
  distance_m: z.undefined().optional(),
});

const breakdown = row.extend({
  breakdown: z.union([worked.extend({ passengers: count }), notWorked]),
  car: z
    .object({ make: z.string(), model: z.string(), year: count, source: z.string() })
    .nullable(),
  fuel: z.object({ source: z.string(), effective_on: z.string() }).nullable(),
});

/** `{ price: null }` while cost sharing is off; null for a malformed answer. */
export function parseTripPriceBreakdown(
  answer: unknown,
): { price: TripPriceBreakdown | null } | null {
  if (answer === null) return { price: null };
  const parsed = breakdown.safeParse(answer);
  if (!parsed.success) return null;
  const { breakdown: b, car, fuel } = parsed.data;
  return {
    price: {
      ...readRow(parsed.data),
      passengers: b.passengers ?? null,
      unavailable: 'unavailable' in b ? (b.unavailable ?? null) : null,
      working:
        b.distance_m === undefined
          ? null
          : {
              distanceM: b.distance_m,
              energyPer100km: b.energy_per_100km,
              energyUnit: b.energy_unit,
              peakFactor: b.peak_factor,
              lbpPerUsd: b.fx_lbp_per_usd,
              energyCostLbp: b.energy_cost_lbp,
              driverWeight: b.driver_weight,
              minimumApplied: b.minimum_applied,
            },
      car,
      fuel: fuel === null ? null : { source: fuel.source, effectiveOn: fuel.effective_on },
    },
  };
}

/** `{ share: null }` while cost sharing is off; null for a malformed answer. */
export function parseSeatShare(answer: unknown): { share: SeatShare | null } | null {
  if (answer === null) return { share: null };
  const parsed = z.object(share).safeParse(answer);
  return parsed.success ? { share: readShare(parsed.data) } : null;
}
