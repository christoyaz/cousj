// B32's driver pin search (03 §4.4; 05 M28 Reads; 08 V-3, V-9): search_passenger_requests(trip_id), as
// 20261221160000_b32_pin_search_invited.sql builds it. A row is an open passenger pin along the driver's own
// trip, seen as an area (never the pin's own point), with the passenger's full name and mark, the time the
// passenger needs, the cheap detour estimate and `invited`: true while the caller's own invite from that pin is
// pending, so M28 shows the row as "Invited" after a reload too. The parsed value keeps only the keys the sheet
// uses: an unknown key (an e-mail, a role, a faculty, an exact point) is dropped. A list of more than the
// server's 20, one pin twice, or any row that breaks a rule here makes the whole answer null, so a screen never
// draws half an answer. A malformed answer is null.
import { z } from 'zod';

export const PASSENGER_PIN_TIME_KINDS = ['arrive_by', 'depart_at'] as const;
/** What the passenger's time means: they must arrive by it, or they leave at it (02, `time_kind`). */
export type PassengerPinTimeKind = (typeof PASSENGER_PIN_TIME_KINDS)[number];

/** The most rows the server returns (`match.max_results` is capped at 20). */
export const PASSENGER_PIN_MAX_ROWS = 20;

/** One pin M28 shows. */
export interface PassengerPin {
  /** The pin's id (`passenger_request_id`): what the invite names. */
  id: string;
  passenger: { firstName: string; lastName: string; verified: boolean };
  /** 08 V-9's circle around the pin: its centre, radius in metres and the nearest place's name, if any. */
  area: { centre: { lat: number; lng: number }; radiusM: number; locality: string | null };
  timeKind: PassengerPinTimeKind;
  neededAt: string;
  note: string | null;
  /** The detour estimate in whole buckets of `match.detour_bucket_s`, not to the second. */
  estDetourS: number;
  /** The pin's time minus the trip's own (the promise to a campus, the departure from it), in seconds. */
  timeDeltaS: number;
  /** True while the caller's own invite from this pin is pending. */
  invited: boolean;
}

const text = z.string().min(1);

const row = z.object({
  passenger_request_id: z.uuid(),
  passenger: z.object({ first_name: text, last_name: text, verified: z.boolean() }),
  area: z.object({
    centre: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
    // The server only sends 500 or 1000; anything near a point fails closed.
    radius_m: z.int().min(500),
    locality: text.nullable(),
  }),
  time_kind: z.enum(PASSENGER_PIN_TIME_KINDS),
  needed_at: z.iso.datetime({ offset: true }),
  note: z.string().nullable(),
  est_detour_s: z.int().min(0),
  time_delta_s: z.int(),
  invited: z.boolean(),
});

const rows = z
  .array(row)
  .max(PASSENGER_PIN_MAX_ROWS)
  .refine(
    (list) => new Set(list.map((r) => r.passenger_request_id.toLowerCase())).size === list.length,
  );

/** search_passenger_requests's rows, in the server's order (nearest detour first). Null when malformed. */
export function parsePassengerPins(answer: unknown): PassengerPin[] | null {
  const parsed = rows.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map((r) => ({
    id: r.passenger_request_id,
    passenger: {
      firstName: r.passenger.first_name,
      lastName: r.passenger.last_name,
      verified: r.passenger.verified,
    },
    area: {
      centre: { lat: r.area.centre.lat, lng: r.area.centre.lng },
      radiusM: r.area.radius_m,
      locality: r.area.locality,
    },
    timeKind: r.time_kind,
    neededAt: r.needed_at,
    note: r.note,
    estDetourS: r.est_detour_s,
    timeDeltaS: r.time_delta_s,
    invited: r.invited,
  }));
}
