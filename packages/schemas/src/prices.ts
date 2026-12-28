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

/** preview_seat_share also says why there is no amount, or how it was worked out. */
export interface SeatPreview extends SeatShare {
  unavailable?: string;
  passengers?: number;
  working?: SeatShareWorking;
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
  /** The energy price used: LBP per 20 litres when energyUnit is `l`, per kWh when it is `kwh`. */
  energyPriceLbp: number;
  driverWeight: number;
  minimumApplied: boolean;
}

export interface TripPriceBreakdown extends TripPrice {
  passengers: number | null;
  /** `lowered` or `free` when the driver chose it; null when the server said nothing. */
  driverMode: 'auto' | 'lowered' | 'free' | null;
  /** Why there is no amount, when the state is `unavailable`. */
  unavailable: string | null;
  /** Null when nothing was worked out: an unavailable amount, or a seat the driver made free. */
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

const driverMode = z.enum(['auto', 'lowered', 'free']);

const worked = {
  driver_mode: driverMode,
  passengers: count,
  distance_m: count,
  energy_per_100km: measure,
  peak_factor: measure,
  fx_lbp_per_usd: measure,
  energy_cost_lbp: measure,
  driver_weight: measure,
  minimum_applied: z.boolean(),
};

const litres = z.object({ ...worked, energy_unit: z.literal('l'), price_lbp_per_20l: measure });
const kwh = z.object({ ...worked, energy_unit: z.literal('kwh'), price_lbp_per_kwh: measure });

const notWorked = z.object({
  driver_mode: driverMode.optional(),
  passengers: count.optional(),
  unavailable: z.string().optional(),
  distance_m: z.undefined().optional(),
});

const breakdown = row.extend({
  breakdown: z.union([litres, kwh, notWorked]),
  car: z
    .object({ make: z.string(), model: z.string(), year: count, source: z.string() })
    .nullable(),
  fuel: z.object({ source: z.string(), effective_on: z.string() }).nullable(),
});

function readWorking(b: z.infer<typeof litres> | z.infer<typeof kwh>): SeatShareWorking {
  return {
    distanceM: b.distance_m,
    energyPer100km: b.energy_per_100km,
    energyUnit: b.energy_unit,
    peakFactor: b.peak_factor,
    lbpPerUsd: b.fx_lbp_per_usd,
    energyCostLbp: b.energy_cost_lbp,
    energyPriceLbp: b.energy_unit === 'l' ? b.price_lbp_per_20l : b.price_lbp_per_kwh,
    driverWeight: b.driver_weight,
    minimumApplied: b.minimum_applied,
  };
}

// A working that does not parse costs the sheet its link, never the amount.
const preview = z.object({
  ...share,
  breakdown: z.union([litres, kwh, notWorked]).optional().catch(undefined),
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
      driverMode: b.driver_mode ?? null,
      unavailable: 'unavailable' in b ? (b.unavailable ?? null) : null,
      working: b.distance_m === undefined ? null : readWorking(b),
      car,
      fuel: fuel === null ? null : { source: fuel.source, effectiveOn: fuel.effective_on },
    },
  };
}

/** `{ share: null }` while cost sharing is off; null for a malformed answer. */
export function parseSeatShare(answer: unknown): { share: SeatPreview | null } | null {
  if (answer === null) return { share: null };
  const parsed = preview.safeParse(answer);
  if (!parsed.success) return null;
  const b = parsed.data.breakdown;
  const why = b !== undefined && 'unavailable' in b ? b.unavailable : undefined;
  return {
    share: {
      ...readShare(parsed.data),
      ...(why === undefined ? {} : { unavailable: why }),
      ...(b?.distance_m === undefined
        ? {}
        : { passengers: b.passengers ?? 1, working: readWorking(b) }),
    },
  };
}
